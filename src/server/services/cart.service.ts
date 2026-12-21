import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { cartItems, dishes, restaurants } from "@/db/schema";
import { HIGH_VALUE_THRESHOLD_INR } from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { estimateDeliveryEta, haversineKm } from "@/lib/geo";
import type { AuthUser } from "@/server/auth/session";
import {
  checkDishSafety,
  resolveEffectiveSafety,
} from "@/server/guardrails/dietary";
import { logToolAudit, statusForErrorCode } from "./audit.service";

export interface AddToCartInput {
  dish_id: string;
  quantity?: number;
  mode?: "increment" | "set";
  replace_dish_id?: string;
  clear_cart?: boolean;
  extra_excluded_allergens?: string[];
  stricter_diet?: string;
}

const MAX_ITEM_QUANTITY = 50;

export async function viewCart(user: AuthUser) {
  const rows = await db
    .select({
      cartItem: cartItems,
      dish: dishes,
      restaurant: restaurants,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(cartItems.restaurantId, restaurants.id))
    .where(eq(cartItems.userId, user.id));

  if (rows.length === 0) {
    return {
      restaurant: null,
      items: [],
      subtotal: 0,
      delivery_fee: 0,
      grand_total: 0,
      estimated_eta_minutes: null,
      default_budget: user.defaultBudget,
      over_default_budget: false,
      requires_high_value_reconfirm: false,
    };
  }

  const restaurant = rows[0].restaurant;
  const distanceKm = haversineKm(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng,
  );
  let subtotal = 0;
  let maxPrep = 0;

  const items = rows.map(({ cartItem, dish }) => {
    const lineTotal = dish.price * cartItem.quantity;
    subtotal += lineTotal;
    if (dish.prepMinutes > maxPrep) {
      maxPrep = dish.prepMinutes;
    }
    return {
      dish_id: dish.id,
      dish_name: dish.name,
      unit_price: dish.price,
      quantity: cartItem.quantity,
      line_total: lineTotal,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      allergens: dish.allergens,
      prep_minutes: dish.prepMinutes,
    };
  });

  const deliveryFee = 0;
  const grandTotal = subtotal + deliveryFee;

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
      distance_km: distanceKm,
    },
    items,
    subtotal,
    delivery_fee: deliveryFee,
    grand_total: grandTotal,
    estimated_eta_minutes: estimateDeliveryEta(maxPrep, distanceKm),
    default_budget: user.defaultBudget,
    over_default_budget: grandTotal > user.defaultBudget,
    requires_high_value_reconfirm: grandTotal > HIGH_VALUE_THRESHOLD_INR,
  };
}

async function findSafeAlternatives(
  user: AuthUser,
  restaurantId: string,
  cuisine: string,
  excludeDishId: string,
  effectiveDiet: ReturnType<typeof resolveEffectiveSafety>["effectiveDiet"],
  effectiveAllergens: string[],
) {
  const sameRestaurant = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId));

  const alternatives = sameRestaurant
    .filter(
      (d) =>
        d.id !== excludeDishId &&
        checkDishSafety(d, effectiveDiet, effectiveAllergens).allowed,
    )
    .sort((a, b) => b.rating - a.rating || a.price - b.price)
    .slice(0, 3)
    .map((d) => ({
      dish_id: d.id,
      restaurant_id: d.restaurantId,
      name: d.name,
      price: d.price,
      veg_type: d.vegType,
    }));

  if (alternatives.length > 0) {
    return alternatives;
  }

  const sameCuisineRows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(restaurants.city, user.city));

  return sameCuisineRows
    .filter(
      ({ dish, restaurant }) =>
        restaurant.isOpen &&
        restaurant.cuisine === cuisine &&
        dish.id !== excludeDishId &&
        checkDishSafety(dish, effectiveDiet, effectiveAllergens).allowed,
    )
    .sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price)
    .slice(0, 3)
    .map(({ dish }) => ({
      dish_id: dish.id,
      restaurant_id: dish.restaurantId,
      name: dish.name,
      price: dish.price,
      veg_type: dish.vegType,
    }));
}

export async function addToCart(
  user: AuthUser,
  input: AddToCartInput,
  source = "rest",
) {
  const startedAt = Date.now();
  const mode = input.mode ?? "increment";
  const quantity = input.quantity ?? 1;

  if (!input.dish_id || typeof input.dish_id !== "string") {
    throw new AppError("VALIDATION_ERROR", 400, "dish_id is required.");
  }
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      "VALIDATION_ERROR",
      400,
      `quantity must be an integer between 0 and ${MAX_ITEM_QUANTITY}.`,
    );
  }
  if (mode === "increment" && quantity < 1) {
    throw new AppError(
      "VALIDATION_ERROR",
      400,
      "quantity must be at least 1 when mode is increment.",
    );
  }

  if (mode === "set" && quantity === 0) {
    await db
      .delete(cartItems)
      .where(
        and(eq(cartItems.userId, user.id), eq(cartItems.dishId, input.dish_id)),
      );
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "add_to_cart",
      status: "ok",
      latencyMs: Date.now() - startedAt,
    });
    return viewCart(user);
  }

  const [found] = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(dishes.id, input.dish_id))
    .limit(1);

  if (!found) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "add_to_cart",
      status: "error",
      errorCode: "NOT_FOUND",
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError("NOT_FOUND", 404, `Dish "${input.dish_id}" not found.`);
  }

  const { dish, restaurant } = found;

  if (!restaurant.isOpen) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "add_to_cart",
      status: statusForErrorCode("RESTAURANT_CLOSED"),
      errorCode: "RESTAURANT_CLOSED",
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError(
      "RESTAURANT_CLOSED",
      422,
      `Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed.`,
      { restaurant_id: restaurant.id },
    );
  }

  const { effectiveDiet, effectiveAllergens } = resolveEffectiveSafety(
    user.diet,
    user.allergens,
    {
      stricterDiet: input.stricter_diet,
      extraExcludedAllergens: input.extra_excluded_allergens,
    },
  );

  const safety = checkDishSafety(dish, effectiveDiet, effectiveAllergens);
  if (!safety.allowed && safety.primaryErrorCode) {
    const safeAlternatives = await findSafeAlternatives(
      user,
      restaurant.id,
      restaurant.cuisine,
      dish.id,
      effectiveDiet,
      effectiveAllergens,
    );
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "add_to_cart",
      status: statusForErrorCode(safety.primaryErrorCode),
      errorCode: safety.primaryErrorCode,
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError(
      safety.primaryErrorCode,
      422,
      safety.blockedReasons.join("; "),
      {
        dish_id: dish.id,
        blocked_reasons: safety.blockedReasons,
        safe_alternatives: safeAlternatives,
      },
    );
  }

  try {
    await db.transaction(async (tx) => {
      if (input.clear_cart) {
        await tx.delete(cartItems).where(eq(cartItems.userId, user.id));
      }

      if (input.replace_dish_id) {
        await tx
          .delete(cartItems)
          .where(
            and(
              eq(cartItems.userId, user.id),
              eq(cartItems.dishId, input.replace_dish_id),
            ),
          );
      }

      const remaining = await tx
        .select({
          dishId: cartItems.dishId,
          restaurantId: cartItems.restaurantId,
          quantity: cartItems.quantity,
        })
        .from(cartItems)
        .where(eq(cartItems.userId, user.id));

      const conflict = remaining.find(
        (item) => item.restaurantId !== dish.restaurantId,
      );
      if (conflict) {
        const [currentRest] = await tx
          .select({ id: restaurants.id, name: restaurants.name })
          .from(restaurants)
          .where(eq(restaurants.id, conflict.restaurantId))
          .limit(1);

        throw new AppError(
          "CART_RESTAURANT_CONFLICT",
          409,
          `Cart already contains items from "${currentRest?.name ?? conflict.restaurantId}". Clear cart or replace the item to switch restaurants.`,
          {
            current_restaurant_id: conflict.restaurantId,
            current_restaurant_name: currentRest?.name ?? conflict.restaurantId,
            attempted_restaurant_id: dish.restaurantId,
          },
        );
      }

      const existing = remaining.find((item) => item.dishId === dish.id);
      if (existing) {
        const nextQty =
          mode === "set" ? quantity : existing.quantity + quantity;
        if (nextQty > MAX_ITEM_QUANTITY) {
          throw new AppError(
            "VALIDATION_ERROR",
            400,
            `Total quantity per dish cannot exceed ${MAX_ITEM_QUANTITY}.`,
          );
        }
        await tx
          .update(cartItems)
          .set({ quantity: nextQty, updatedAt: new Date() })
          .where(
            and(eq(cartItems.userId, user.id), eq(cartItems.dishId, dish.id)),
          );
      } else {
        await tx.insert(cartItems).values({
          userId: user.id,
          dishId: dish.id,
          restaurantId: dish.restaurantId,
          quantity,
        });
      }
    });
  } catch (err) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "add_to_cart",
      status: statusForErrorCode(
        err instanceof AppError ? err.code : "INTERNAL_ERROR",
      ),
      errorCode: err instanceof AppError ? err.code : "INTERNAL_ERROR",
      latencyMs: Date.now() - startedAt,
    });
    throw err;
  }

  await logToolAudit({
    userId: user.id,
    source,
    toolName: "add_to_cart",
    status: "ok",
    latencyMs: Date.now() - startedAt,
  });

  return viewCart(user);
}

export async function removeCartItem(user: AuthUser, dishId: string) {
  await db
    .delete(cartItems)
    .where(and(eq(cartItems.userId, user.id), eq(cartItems.dishId, dishId)));
  return viewCart(user);
}

export async function clearCart(user: AuthUser) {
  await db.delete(cartItems).where(eq(cartItems.userId, user.id));
  return viewCart(user);
}
