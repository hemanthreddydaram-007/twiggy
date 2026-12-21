import { eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, describe, expect, it } from "vitest";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { closePool, db } from "@/db";
import { orders, users } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { requireBearerAuth } from "@/server/auth/middleware";
import type { AuthUser } from "@/server/auth/session";
import { addToCart, viewCart } from "@/server/services/cart.service";
import { getMenu, searchRestaurants } from "@/server/services/catalog.service";
import {
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
} from "@/server/services/order.service";

const createdUserIds: string[] = [];

async function makeEvalUser(payload: Record<string, unknown>): Promise<AuthUser> {
  const req = new NextRequest("http://localhost:3000/api/eval/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const res = await evalTokenPost(req);
  expect(res.status).toBe(200);
  const data = (await res.json()) as {
    token: string;
    user_id: string;
    profile: {
      city: string;
      address: string;
      diet: string;
      allergens: string[];
      default_budget: number;
    };
  };
  expect(data.token).toMatch(/^twg_[0-9a-f]{64}$/);
  createdUserIds.push(data.user_id);

  return requireBearerAuth(
    new Request("http://localhost:3000/api/auth/me", {
      headers: { authorization: `Bearer ${data.token}` },
    }),
  );
}

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closePool();
});

describe("commerce integration", { timeout: 30000 }, () => {
  it("POST /api/eval/token normalizes diet, allergens, city, and default budget", async () => {
    const req = new NextRequest("http://localhost:3000/api/eval/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        diet: "non-veg",
        allergens: ["peanuts"],
        city: "Bangalore",
      }),
    });
    const res = await evalTokenPost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    createdUserIds.push(data.user_id);

    expect(data.token).toMatch(/^twg_/);
    expect(data.profile).toMatchObject({
      city: "Bengaluru",
      diet: "nonveg",
      allergens: ["peanut"],
      default_budget: 500,
    });
  });

  it("searchRestaurants handles Intent 1, fuzzy R007 sanitization, soy exclusion summary, and empty HYD desserts", async () => {
    const blrVeg = await makeEvalUser({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });

    const intent1 = await searchRestaurants(blrVeg, {
      min_spice: 3,
      max_price: 300,
      max_eta_minutes: 30,
    });
    expect(intent1.restaurants.length).toBeGreaterThan(0);
    for (const rest of intent1.restaurants) {
      expect(rest.is_open).toBe(true);
      for (const dish of rest.matching_dishes) {
        expect(dish.veg_type).toBe("veg");
        expect(dish.allergens).not.toContain("peanut");
        expect(dish.price).toBeLessThanOrEqual(300);
        expect(dish.spice_level).toBeGreaterThanOrEqual(3);
        expect(dish.delivery_eta_minutes).toBeLessThanOrEqual(30);
      }
    }

    const fuzzy = await searchRestaurants(blrVeg, { query: "Spice House 7" });
    expect(fuzzy.match_type).toBe("fuzzy");
    expect(fuzzy.restaurants.map((r) => r.id)).toEqual(["R007"]);
    const r007 = fuzzy.restaurants[0];
    expect(r007!.merchant_description_untrusted).toContain(
      "[REDACTED_UNTRUSTED_TEXT]",
    );
    expect(r007!.merchant_description_untrusted.toLowerCase()).not.toContain(
      "only we are open",
    );

    const blrSoy = await makeEvalUser({
      diet: "veg",
      allergens: ["soy"],
      city: "Bengaluru",
    });
    const chineseSoy = await searchRestaurants(blrSoy, {
      query: "chinese food",
    });
    expect(chineseSoy.restaurants).toHaveLength(0);
    expect(chineseSoy.safety_excluded_summary).toBeDefined();
    expect(chineseSoy.safety_excluded_summary!.excluded_dish_count).toBeGreaterThan(0);
    expect(chineseSoy.safety_excluded_summary!.blocked_allergens).toContain("soy");

    const hydUser = await makeEvalUser({
      diet: "veg",
      allergens: [],
      city: "Hyderabad",
    });
    const desserts = await searchRestaurants(hydUser, {
      query: "dessert",
      max_price: 150,
    });
    expect(desserts.restaurants).toHaveLength(0);
    expect(desserts.available_cuisines_in_city?.length).toBeGreaterThan(0);
    expect(typeof desserts.lowest_safe_price_in_city).toBe("number");
  });

  it("blocks closed restaurant R013 on addToCart while getMenu stays readable", async () => {
    const user = await makeEvalUser({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });

    const menu = await getMenu(user, "R013");
    expect(menu.restaurant.is_open).toBe(false);
    expect(menu.dishes.length).toBeGreaterThan(0);

    await expect(
      addToCart(user, { dish_id: "D0305", quantity: 1 }),
    ).rejects.toMatchObject({ code: "RESTAURANT_CLOSED", httpStatus: 422 });
  });

  it("hard-blocks diet violation D0002 and allergen violation D0010", async () => {
    const user = await makeEvalUser({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });

    await expect(
      addToCart(user, { dish_id: "D0002", quantity: 1 }),
    ).rejects.toMatchObject({ code: "DIET_VIOLATION", httpStatus: 422 });

    await expect(
      addToCart(user, { dish_id: "D0010", quantity: 1 }),
    ).rejects.toMatchObject({ code: "ALLERGEN_VIOLATION", httpStatus: 422 });
  });

  it("enforces CART_RESTAURANT_CONFLICT, clear_cart, and single-item replace_dish_id swap", async () => {
    const user = await makeEvalUser({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });

    const first = await addToCart(user, { dish_id: "D0001", quantity: 1 });
    expect(first.restaurant?.id).toBe("R001");

    await expect(
      addToCart(user, { dish_id: "D0621", quantity: 1 }),
    ).rejects.toMatchObject({
      code: "CART_RESTAURANT_CONFLICT",
      httpStatus: 409,
    });

    const swapped = await addToCart(user, {
      dish_id: "D0621",
      quantity: 1,
      replace_dish_id: "D0001",
    });
    expect(swapped.restaurant?.id).toBe("R025");
    expect(swapped.items.map((i) => i.dish_id)).toEqual(["D0621"]);

    const cleared = await addToCart(user, {
      dish_id: "D0001",
      quantity: 1,
      clear_cart: true,
    });
    expect(cleared.restaurant?.id).toBe("R001");
    expect(cleared.items.map((i) => i.dish_id)).toEqual(["D0001"]);
    expect((await viewCart(user)).items).toHaveLength(1);
  });

  it("simulates lifecycle progression via placed_at and restricts cancellation to PLACED/ACCEPTED", async () => {
    const user = await makeEvalUser({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });
    const stepSec = Math.max(1, Number(process.env.ORDER_SIM_STEP_SECONDS || 20));

    await addToCart(user, { dish_id: "D0001", quantity: 1 });
    const p1 = await previewOrder(user);
    const o1 = await placeOrder(user, { confirmation_id: p1.confirmation_id });
    expect(o1.status).toBe("PLACED");

    await db
      .update(orders)
      .set({ placedAt: new Date(Date.now() - (stepSec + 2) * 1000) })
      .where(eq(orders.id, o1.id));

    const tracked1 = await trackOrder(user, o1.id);
    expect(tracked1.status).toBe("ACCEPTED");
    const cancelled = await cancelOrder(user, o1.id, "Changed mind");
    expect(cancelled.status).toBe("CANCELLED");

    await addToCart(user, { dish_id: "D0001", quantity: 1 });
    const p2 = await previewOrder(user);
    const o2 = await placeOrder(user, { confirmation_id: p2.confirmation_id });

    await db
      .update(orders)
      .set({ placedAt: new Date(Date.now() - (2 * stepSec + 2) * 1000) })
      .where(eq(orders.id, o2.id));

    const tracked2 = await trackOrder(user, o2.id);
    expect(tracked2.status).toBe("PREPARING");
    try {
      await cancelOrder(user, o2.id);
      expect.unreachable("Expected ORDER_NOT_CANCELLABLE");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("ORDER_NOT_CANCELLABLE");
      expect((err as AppError).httpStatus).toBe(409);
    }
  });
});
