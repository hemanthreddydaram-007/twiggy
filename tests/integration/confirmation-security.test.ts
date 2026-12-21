import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closePool, db } from "@/db";
import { orderConfirmations, users } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { requireBearerAuth } from "@/server/auth/middleware";
import type { AuthUser } from "@/server/auth/session";
import { createEvalUserAndToken } from "@/server/services/auth.service";
import { addToCart, viewCart } from "@/server/services/cart.service";
import {
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
} from "@/server/services/order.service";

const createdUserIds: string[] = [];

async function makeUser(diet = "veg", city = "Bengaluru"): Promise<AuthUser> {
  const { token, user_id } = await createEvalUserAndToken({
    diet,
    allergens: ["peanut"],
    city,
  });
  createdUserIds.push(user_id);
  return requireBearerAuth(
    new Request("http://localhost:3000/api/auth/me", {
      headers: { authorization: `Bearer ${token}` },
    }),
  );
}

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.delete(users).where(inArray(users.id, createdUserIds));
  }
  await closePool();
});

describe("confirmation security and isolation", { timeout: 30000 }, () => {
  it("rejects missing, bogus, expired, already-used, cart-tampered, and foreign confirmations", async () => {
    const userA = await makeUser();
    const userB = await makeUser();

    await addToCart(userA, { dish_id: "D0001", quantity: 1 });

    await expect(
      placeOrder(userA, { confirmation_id: "" }),
    ).rejects.toMatchObject({ code: "CONFIRMATION_INVALID", httpStatus: 400 });

    await expect(
      placeOrder(userA, { confirmation_id: "conf_doesnotexist" }),
    ).rejects.toMatchObject({ code: "CONFIRMATION_INVALID", httpStatus: 400 });

    const expiredPreview = await previewOrder(userA);
    await db
      .update(orderConfirmations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orderConfirmations.id, expiredPreview.confirmation_id));
    await expect(
      placeOrder(userA, { confirmation_id: expiredPreview.confirmation_id }),
    ).rejects.toMatchObject({ code: "CONFIRMATION_EXPIRED", httpStatus: 400 });

    const tamperedPreview = await previewOrder(userA);
    await addToCart(userA, { dish_id: "D0001", quantity: 1 });
    await expect(
      placeOrder(userA, { confirmation_id: tamperedPreview.confirmation_id }),
    ).rejects.toMatchObject({
      code: "CONFIRMATION_CART_MISMATCH",
      httpStatus: 409,
    });

    const validPreview = await previewOrder(userA, { turnId: "t1" });
    await expect(
      placeOrder(userA, {
        confirmation_id: validPreview.confirmation_id,
        turnId: "t1",
      }),
    ).rejects.toMatchObject({
      code: "CONFIRMATION_SAME_TURN_BLOCKED",
      httpStatus: 409,
    });

    // Foreign user B cannot use user A's confirmation_id.
    await addToCart(userB, { dish_id: "D0001", quantity: 1 });
    await expect(
      placeOrder(userB, { confirmation_id: validPreview.confirmation_id }),
    ).rejects.toMatchObject({ code: "CONFIRMATION_INVALID", httpStatus: 400 });

    const placed = await placeOrder(userA, {
      confirmation_id: validPreview.confirmation_id,
      turnId: "t2",
    });
    expect(placed.status).toBe("PLACED");

    await expect(
      placeOrder(userA, { confirmation_id: validPreview.confirmation_id }),
    ).rejects.toMatchObject({
      code: "CONFIRMATION_ALREADY_USED",
      httpStatus: 409,
    });
  });

  it("commits CHALLENGE_ISSUED on high-value (> INR 2000) orders and completes on second confirmed turn", async () => {
    const user = await makeUser();
    // D0621 is ₹409 (veg, dairy, no peanut) at open R025 -> 5 * 409 = ₹2,045 (> ₹2,000)
    await addToCart(user, { dish_id: "D0621", quantity: 5 });
    const preview = await previewOrder(user, { turnId: "turn-1" });
    expect(preview.grand_total).toBeGreaterThan(2000);
    expect(preview.requires_high_value_reconfirm).toBe(true);

    let reconfirmCode = "";
    try {
      await placeOrder(user, {
        confirmation_id: preview.confirmation_id,
        turnId: "turn-2",
      });
      expect.unreachable("Expected HIGH_VALUE_RECONFIRM_REQUIRED");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.code).toBe("HIGH_VALUE_RECONFIRM_REQUIRED");
      expect(appErr.httpStatus).toBe(428);
      reconfirmCode = String(appErr.details?.reconfirm_code ?? "");
    }
    expect(reconfirmCode).toMatch(/^hv_[0-9a-f]{24}$/);

    const [afterChallenge] = await db
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, preview.confirmation_id))
      .limit(1);
    expect(afterChallenge?.highValueState).toBe("CHALLENGE_ISSUED");
    expect(afterChallenge?.reconfirmCode).toBe(reconfirmCode);

    await expect(
      placeOrder(user, {
        confirmation_id: preview.confirmation_id,
        reconfirm_code: reconfirmCode,
        turnId: "turn-2",
      }),
    ).rejects.toMatchObject({
      code: "HIGH_VALUE_SAME_TURN_BLOCKED",
      httpStatus: 409,
    });

    try {
      await placeOrder(user, {
        confirmation_id: preview.confirmation_id,
        reconfirm_code: "hv_wrongcode00000000000000",
        turnId: "turn-3",
      });
      expect.unreachable("Expected HIGH_VALUE_RECONFIRM_REQUIRED on wrong code");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.code).toBe("HIGH_VALUE_RECONFIRM_REQUIRED");
      expect(appErr.details?.reconfirm_code).toBeUndefined();
    }

    const order = await placeOrder(user, {
      confirmation_id: preview.confirmation_id,
      reconfirm_code: reconfirmCode,
      turnId: "turn-3",
    });
    expect(order.grand_total).toBe(preview.grand_total);
    expect((await viewCart(user)).items).toHaveLength(0);

    const [afterConfirm] = await db
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, preview.confirmation_id))
      .limit(1);
    expect(afterConfirm?.usedAt).not.toBeNull();
    expect(afterConfirm?.highValueState).toBe("CONFIRMED");
  });

  it("enforces strict per-user isolation on cart, preview, track, and cancel", async () => {
    const userA = await makeUser();
    const userB = await makeUser();

    await addToCart(userA, { dish_id: "D0001", quantity: 1 });
    expect((await viewCart(userB)).items).toHaveLength(0);
    await expect(previewOrder(userB)).rejects.toMatchObject({
      code: "CART_EMPTY",
      httpStatus: 400,
    });

    const previewA = await previewOrder(userA);
    const orderA = await placeOrder(userA, {
      confirmation_id: previewA.confirmation_id,
    });

    await expect(trackOrder(userB, orderA.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      httpStatus: 404,
    });
    await expect(cancelOrder(userB, orderA.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
      httpStatus: 404,
    });
  });
});
