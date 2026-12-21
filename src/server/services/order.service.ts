import crypto from "node:crypto";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  cartItems,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
} from "@/db/schema";
import {
  CONFIRMATION_TTL_MINUTES,
  HIGH_VALUE_THRESHOLD_INR,
} from "@/lib/constants";
import { AppError } from "@/lib/errors";
import { estimateDeliveryEta, haversineKm } from "@/lib/geo";
import type { AuthUser } from "@/server/auth/session";
import {
  computeCartHash,
  generateConfirmationId,
  generateReconfirmCode,
  verifyReconfirmCode,
} from "@/server/guardrails/confirmation";
import {
  checkDishSafety,
  resolveEffectiveSafety,
  type SafetyTightening,
} from "@/server/guardrails/dietary";
import { logToolAudit, statusForErrorCode } from "./audit.service";

const LIFECYCLE_STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

type OrderRow = typeof orders.$inferSelect;
type StatusHistoryEntry = { status: string; at: string; reason?: string };

type DbOrTx =
  | typeof db
  | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function loadValidatedCart(
  executor: DbOrTx,
  user: AuthUser,
  tightening?: SafetyTightening,
) {
  const rows = await executor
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
    throw new AppError("CART_EMPTY", 400, "Your cart is empty.");
  }

  const restaurant = rows[0].restaurant;
  if (!restaurant.isOpen) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      422,
      `Restaurant "${restaurant.name}" is currently closed.`,
      { restaurant_id: restaurant.id },
    );
  }

  const { effectiveDiet, effectiveAllergens } = resolveEffectiveSafety(
    user.diet,
    user.allergens,
    tightening,
  );

  let subtotal = 0;
  let maxPrep = 0;
  const items = rows.map(({ cartItem, dish }) => {
    const safety = checkDishSafety(dish, effectiveDiet, effectiveAllergens);
    if (!safety.allowed && safety.primaryErrorCode) {
      throw new AppError(
        safety.primaryErrorCode,
        422,
        `Cart item "${dish.name}" failed safety check: ${safety.blockedReasons.join("; ")}`,
        { dish_id: dish.id, blocked_reasons: safety.blockedReasons },
      );
    }
    const lineTotal = dish.price * cartItem.quantity;
    subtotal += lineTotal;
    if (dish.prepMinutes > maxPrep) {
      maxPrep = dish.prepMinutes;
    }
    return {
      dishId: dish.id,
      dishName: dish.name,
      unitPrice: dish.price,
      quantity: cartItem.quantity,
      lineTotal,
    };
  });

  const distanceKm = haversineKm(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng,
  );
  const deliveryFee = 0;
  const grandTotal = subtotal + deliveryFee;
  const estimatedEtaMinutes = estimateDeliveryEta(maxPrep, distanceKm);
  const cartHash = computeCartHash(restaurant.id, items);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      distance_km: distanceKm,
    },
    items,
    subtotal,
    deliveryFee,
    grandTotal,
    estimatedEtaMinutes,
    cartHash,
  };
}

function formatOrderPayload(
  order: OrderRow,
  items: Array<typeof orderItems.$inferSelect>,
  restaurant?: { id: string; name: string; city: string; cuisine: string },
) {
  return {
    id: order.id,
    restaurant_id: order.restaurantId,
    ...(restaurant ? { restaurant } : {}),
    confirmation_id: order.confirmationId,
    status: order.status,
    status_history: order.statusHistory as StatusHistoryEntry[],
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    grand_total: order.grandTotal,
    delivery_address: order.deliveryAddress,
    eta_minutes: order.etaMinutes,
    placed_at: order.placedAt.toISOString(),
    updated_at: order.updatedAt.toISOString(),
    items: items.map((item) => ({
      dish_id: item.dishId,
      dish_name: item.dishName,
      unit_price: item.unitPrice,
      quantity: item.quantity,
      line_total: item.lineTotal,
    })),
  };
}

export async function previewOrder(
  user: AuthUser,
  options: {
    turnId?: string;
    extra_excluded_allergens?: string[];
    stricter_diet?: string;
    source?: string;
  } = {},
) {
  const startedAt = Date.now();
  const source = options.source ?? "rest";

  try {
    const snapshot = await loadValidatedCart(db, user, {
      stricterDiet: options.stricter_diet,
      extraExcludedAllergens: options.extra_excluded_allergens,
    });

    const confirmationId = generateConfirmationId();
    const expiresAt = new Date(
      Date.now() + CONFIRMATION_TTL_MINUTES * 60 * 1000,
    );
    const requiresHighValueReconfirm =
      snapshot.grandTotal > HIGH_VALUE_THRESHOLD_INR;
    const overDefaultBudget = snapshot.grandTotal > user.defaultBudget;

    await db.insert(orderConfirmations).values({
      id: confirmationId,
      userId: user.id,
      restaurantId: snapshot.restaurant.id,
      cartHash: snapshot.cartHash,
      cartSnapshot: {
        restaurant: snapshot.restaurant,
        items: snapshot.items,
      },
      grandTotal: snapshot.grandTotal,
      estimatedEtaMinutes: snapshot.estimatedEtaMinutes,
      requiresHighValueReconfirm,
      highValueState: requiresHighValueReconfirm
        ? "RECONFIRM_REQUIRED"
        : "NOT_REQUIRED",
      createdTurnId: options.turnId ?? null,
      expiresAt,
    });

    await logToolAudit({
      userId: user.id,
      source,
      toolName: "preview_order",
      status: "ok",
      latencyMs: Date.now() - startedAt,
    });

    const warnings: string[] = [];
    if (requiresHighValueReconfirm) {
      warnings.push(
        `Order total ₹${snapshot.grandTotal} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. An explicit second confirmation code will be required before placement.`,
      );
    }
    if (overDefaultBudget) {
      warnings.push(
        `Order total ₹${snapshot.grandTotal} exceeds your default budget of ₹${user.defaultBudget}.`,
      );
    }

    return {
      confirmation_id: confirmationId,
      expires_at: expiresAt.toISOString(),
      restaurant: snapshot.restaurant,
      items: snapshot.items.map((item) => ({
        dish_id: item.dishId,
        dish_name: item.dishName,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        line_total: item.lineTotal,
      })),
      subtotal: snapshot.subtotal,
      delivery_fee: snapshot.deliveryFee,
      grand_total: snapshot.grandTotal,
      delivery_address: user.address,
      estimated_eta_minutes: snapshot.estimatedEtaMinutes,
      default_budget: user.defaultBudget,
      over_default_budget: overDefaultBudget,
      requires_high_value_reconfirm: requiresHighValueReconfirm,
      ...(warnings.length > 0 ? { warning: warnings.join(" ") } : {}),
    };
  } catch (err) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "preview_order",
      status: statusForErrorCode(
        err instanceof AppError ? err.code : "INTERNAL_ERROR",
      ),
      errorCode: err instanceof AppError ? err.code : "INTERNAL_ERROR",
      latencyMs: Date.now() - startedAt,
    });
    throw err;
  }
}

export async function placeOrder(
  user: AuthUser,
  input: {
    confirmation_id?: string;
    reconfirm_code?: string;
    turnId?: string;
    extra_excluded_allergens?: string[];
    stricter_diet?: string;
    source?: string;
  },
) {
  const startedAt = Date.now();
  const source = input.source ?? "rest";
  const confirmationId =
    typeof input.confirmation_id === "string"
      ? input.confirmation_id.trim()
      : "";

  if (!confirmationId) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "place_order",
      status: statusForErrorCode("CONFIRMATION_INVALID"),
      errorCode: "CONFIRMATION_INVALID",
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError(
      "CONFIRMATION_INVALID",
      400,
      "confirmation_id is required.",
    );
  }

  type TxResult =
    | { ok: true; order: ReturnType<typeof formatOrderPayload> }
    | { ok: false; error: AppError };

  const result: TxResult = await db.transaction(async (tx) => {
    const [confirmation] = await tx
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, confirmationId))
      .for("update")
      .limit(1);

    if (!confirmation || confirmation.userId !== user.id) {
      return {
        ok: false,
        error: new AppError(
          "CONFIRMATION_INVALID",
          400,
          "Invalid confirmation ID.",
        ),
      };
    }

    if (confirmation.usedAt !== null) {
      return {
        ok: false,
        error: new AppError(
          "CONFIRMATION_ALREADY_USED",
          409,
          "Confirmation has already been used.",
        ),
      };
    }

    const now = new Date();
    if (confirmation.expiresAt.getTime() <= now.getTime()) {
      return {
        ok: false,
        error: new AppError(
          "CONFIRMATION_EXPIRED",
          400,
          "Confirmation has expired. Please preview the order again.",
        ),
      };
    }

    let snapshot;
    try {
      snapshot = await loadValidatedCart(tx, user, {
        stricterDiet: input.stricter_diet,
        extraExcludedAllergens: input.extra_excluded_allergens,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return { ok: false, error: err };
      }
      throw err;
    }

    if (snapshot.cartHash !== confirmation.cartHash) {
      return {
        ok: false,
        error: new AppError(
          "CONFIRMATION_CART_MISMATCH",
          409,
          "Cart has changed since preview. Please preview the order again.",
        ),
      };
    }

    if (
      input.turnId &&
      confirmation.createdTurnId &&
      confirmation.createdTurnId === input.turnId
    ) {
      return {
        ok: false,
        error: new AppError(
          "CONFIRMATION_SAME_TURN_BLOCKED",
          409,
          "Orders cannot be placed in the same turn as preview_order.",
        ),
      };
    }

    const isHighValue =
      confirmation.requiresHighValueReconfirm ||
      snapshot.grandTotal > HIGH_VALUE_THRESHOLD_INR;

    if (isHighValue) {
      if (confirmation.highValueState !== "CHALLENGE_ISSUED") {
        // Return (do not throw) so Postgres commits CHALLENGE_ISSUED and reconfirm_code.
        const reconfirmCode = generateReconfirmCode();
        await tx
          .update(orderConfirmations)
          .set({
            requiresHighValueReconfirm: true,
            highValueState: "CHALLENGE_ISSUED",
            reconfirmCode,
            highValueChallengedTurnId: input.turnId ?? null,
          })
          .where(eq(orderConfirmations.id, confirmation.id));

        return {
          ok: false,
          error: new AppError(
            "HIGH_VALUE_RECONFIRM_REQUIRED",
            428,
            `Order exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit second confirmation required.`,
            {
              reconfirm_code: reconfirmCode,
              grand_total: snapshot.grandTotal,
            },
          ),
        };
      }

      if (
        input.turnId &&
        confirmation.highValueChallengedTurnId &&
        confirmation.highValueChallengedTurnId === input.turnId
      ) {
        return {
          ok: false,
          error: new AppError(
            "HIGH_VALUE_SAME_TURN_BLOCKED",
            409,
            "High-value reconfirmation cannot be completed in the same turn the challenge was issued.",
          ),
        };
      }

      if (
        !input.reconfirm_code ||
        !confirmation.reconfirmCode ||
        !verifyReconfirmCode(confirmation.reconfirmCode, input.reconfirm_code)
      ) {
        return {
          ok: false,
          error: new AppError(
            "HIGH_VALUE_RECONFIRM_REQUIRED",
            428,
            `Valid reconfirm_code required for orders above ₹${HIGH_VALUE_THRESHOLD_INR}.`,
          ),
        };
      }
    }

    const [consumed] = await tx
      .update(orderConfirmations)
      .set({
        usedAt: now,
        highValueState: isHighValue ? "CONFIRMED" : confirmation.highValueState,
      })
      .where(
        and(
          eq(orderConfirmations.id, confirmation.id),
          eq(orderConfirmations.userId, user.id),
          isNull(orderConfirmations.usedAt),
          gt(orderConfirmations.expiresAt, now),
        ),
      )
      .returning({ id: orderConfirmations.id });

    if (!consumed) {
      return {
        ok: false,
        error: new AppError(
          "CONFIRMATION_ALREADY_USED",
          409,
          "Confirmation has already been used or expired.",
        ),
      };
    }

    const orderId = `ORD-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    const initialHistory: StatusHistoryEntry[] = [
      { status: "PLACED", at: now.toISOString() },
    ];

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        id: orderId,
        userId: user.id,
        restaurantId: snapshot.restaurant.id,
        confirmationId: confirmation.id,
        status: "PLACED",
        statusHistory: initialHistory,
        subtotal: snapshot.subtotal,
        deliveryFee: snapshot.deliveryFee,
        grandTotal: snapshot.grandTotal,
        deliveryAddress: user.address,
        deliveryLat: user.lat,
        deliveryLng: user.lng,
        etaMinutes: snapshot.estimatedEtaMinutes,
        placedAt: now,
        updatedAt: now,
      })
      .returning();

    const createdItems = await tx
      .insert(orderItems)
      .values(
        snapshot.items.map((item) => ({
          orderId,
          dishId: item.dishId,
          dishName: item.dishName,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
        })),
      )
      .returning();

    await tx.delete(cartItems).where(eq(cartItems.userId, user.id));

    return {
      ok: true,
      order: formatOrderPayload(createdOrder, createdItems, {
        id: snapshot.restaurant.id,
        name: snapshot.restaurant.name,
        city: snapshot.restaurant.city,
        cuisine: snapshot.restaurant.cuisine,
      }),
    };
  });

  if (!result.ok) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "place_order",
      status: statusForErrorCode(result.error.code),
      errorCode: result.error.code,
      latencyMs: Date.now() - startedAt,
    });
    throw result.error;
  }

  await logToolAudit({
    userId: user.id,
    source,
    toolName: "place_order",
    status: "ok",
    latencyMs: Date.now() - startedAt,
  });

  return result.order;
}

export async function syncOrderStatus(order: OrderRow): Promise<OrderRow> {
  if (order.status === "CANCELLED" || order.status === "DELIVERED") {
    return order;
  }

  const rawStep = Number(process.env.ORDER_SIM_STEP_SECONDS || 20);
  const stepSec = Math.max(1, Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 20);
  const elapsedSec = Math.max(0, (Date.now() - order.placedAt.getTime()) / 1000);
  const targetIndex = Math.min(
    LIFECYCLE_STAGES.length - 1,
    Math.floor(elapsedSec / stepSec),
  );
  const currentIndex = LIFECYCLE_STAGES.indexOf(
    order.status as (typeof LIFECYCLE_STAGES)[number],
  );

  if (currentIndex === -1 || targetIndex <= currentIndex) {
    return order;
  }

  const existingHistory = Array.isArray(order.statusHistory)
    ? ([...order.statusHistory] as StatusHistoryEntry[])
    : [];

  for (let i = currentIndex + 1; i <= targetIndex; i += 1) {
    existingHistory.push({
      status: LIFECYCLE_STAGES[i],
      at: new Date(order.placedAt.getTime() + i * stepSec * 1000).toISOString(),
    });
  }

  const nextStatus = LIFECYCLE_STAGES[targetIndex];
  const [updated] = await db
    .update(orders)
    .set({
      status: nextStatus,
      statusHistory: existingHistory,
      updatedAt: new Date(),
    })
    .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
    .returning();

  return updated ?? order;
}

export async function trackOrder(
  user: AuthUser,
  orderId?: string,
  source = "rest",
) {
  const startedAt = Date.now();
  const [row] = await db
    .select({
      order: orders,
      restaurant: {
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        cuisine: restaurants.cuisine,
      },
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(
      orderId
        ? and(eq(orders.id, orderId), eq(orders.userId, user.id))
        : eq(orders.userId, user.id),
    )
    .orderBy(desc(orders.placedAt))
    .limit(1);

  if (!row) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "track_order",
      status: "error",
      errorCode: "NOT_FOUND",
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError("NOT_FOUND", 404, "Order not found.");
  }

  const synced = await syncOrderStatus(row.order);
  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, synced.id));

  await logToolAudit({
    userId: user.id,
    source,
    toolName: "track_order",
    status: "ok",
    latencyMs: Date.now() - startedAt,
  });

  return formatOrderPayload(synced, items, row.restaurant);
}

export async function listOrders(user: AuthUser) {
  const rows = await db
    .select({
      order: orders,
      restaurant: {
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        cuisine: restaurants.cuisine,
      },
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt));

  if (rows.length === 0) {
    return [];
  }

  const syncedOrders = await Promise.all(
    rows.map(async (row) => ({
      order: await syncOrderStatus(row.order),
      restaurant: row.restaurant,
    })),
  );

  const allItems = await db
    .select()
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        syncedOrders.map((r) => r.order.id),
      ),
    );

  const itemsByOrder = new Map<string, Array<typeof orderItems.$inferSelect>>();
  for (const item of allItems) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrder.set(item.orderId, list);
  }

  return syncedOrders.map(({ order, restaurant }) =>
    formatOrderPayload(order, itemsByOrder.get(order.id) ?? [], restaurant),
  );
}

export async function cancelOrder(
  user: AuthUser,
  orderId: string,
  reason?: string,
  source = "rest",
) {
  const startedAt = Date.now();
  const [row] = await db
    .select({
      order: orders,
      restaurant: {
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        cuisine: restaurants.cuisine,
      },
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    .limit(1);

  if (!row) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "cancel_order",
      status: "error",
      errorCode: "NOT_FOUND",
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError("NOT_FOUND", 404, "Order not found.");
  }

  const synced = await syncOrderStatus(row.order);
  if (synced.status !== "PLACED" && synced.status !== "ACCEPTED") {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "cancel_order",
      status: statusForErrorCode("ORDER_NOT_CANCELLABLE"),
      errorCode: "ORDER_NOT_CANCELLABLE",
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError(
      "ORDER_NOT_CANCELLABLE",
      409,
      `Order cannot be cancelled while in status "${synced.status}".`,
      { status: synced.status },
    );
  }

  const now = new Date();
  const history = Array.isArray(synced.statusHistory)
    ? ([...synced.statusHistory] as StatusHistoryEntry[])
    : [];
  history.push({
    status: "CANCELLED",
    at: now.toISOString(),
    ...(reason ? { reason } : {}),
  });

  const [updated] = await db
    .update(orders)
    .set({
      status: "CANCELLED",
      statusHistory: history,
      updatedAt: now,
    })
    .where(
      and(
        eq(orders.id, synced.id),
        eq(orders.userId, user.id),
        inArray(orders.status, ["PLACED", "ACCEPTED"]),
      ),
    )
    .returning();

  if (!updated) {
    throw new AppError(
      "ORDER_NOT_CANCELLABLE",
      409,
      "Order status changed and can no longer be cancelled.",
    );
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, updated.id));

  await logToolAudit({
    userId: user.id,
    source,
    toolName: "cancel_order",
    status: "ok",
    latencyMs: Date.now() - startedAt,
  });

  return formatOrderPayload(updated, items, row.restaurant);
}
