"use client";

import {
  AlertTriangle,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { HIGH_VALUE_THRESHOLD_INR } from "@/lib/constants";
import { estimateDeliveryEta } from "@/lib/geo";
import { DietMark } from "./DietMark";
import type { ClientUser } from "./Navbar";

export interface CartData {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    distance_km: number;
  } | null;
  items: Array<{
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[];
    prep_minutes: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  grand_total: number;
  estimated_eta_minutes: number | null;
  default_budget: number;
  over_default_budget: boolean;
  requires_high_value_reconfirm: boolean;
}

function isCartData(payload: unknown): payload is CartData {
  return (
    Boolean(payload) &&
    typeof payload === "object" &&
    Array.isArray((payload as CartData).items) &&
    typeof (payload as CartData).grand_total === "number"
  );
}

function recomputeCart(base: CartData, nextItems: CartData["items"]): CartData {
  if (nextItems.length === 0) {
    return {
      restaurant: null,
      items: [],
      subtotal: 0,
      delivery_fee: 0,
      grand_total: 0,
      estimated_eta_minutes: null,
      default_budget: base.default_budget,
      over_default_budget: false,
      requires_high_value_reconfirm: false,
    };
  }

  let subtotal = 0;
  let maxPrep = 0;
  for (const item of nextItems) {
    subtotal += item.line_total;
    if (item.prep_minutes > maxPrep) {
      maxPrep = item.prep_minutes;
    }
  }
  const grandTotal = subtotal + base.delivery_fee;

  return {
    ...base,
    items: nextItems,
    subtotal,
    grand_total: grandTotal,
    estimated_eta_minutes: base.restaurant
      ? estimateDeliveryEta(maxPrep, base.restaurant.distance_km)
      : base.estimated_eta_minutes,
    over_default_budget: grandTotal > base.default_budget,
    requires_high_value_reconfirm: grandTotal > HIGH_VALUE_THRESHOLD_INR,
  };
}

export function CartPanel({
  cart,
  user,
  onCartUpdated,
  onCartChanged,
}: {
  cart: CartData | null;
  user?: ClientUser | null;
  onCartUpdated: (next: CartData | null) => void;
  onCartChanged: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const cartMutationSeqRef = useRef(0);
  const inFlightCountRef = useRef(0);
  const cartRef = useRef<CartData | null>(cart);
  const committedCartRef = useRef<CartData | null>(cart);

  useEffect(() => {
    if (inFlightCountRef.current === 0) {
      cartRef.current = cart;
      committedCartRef.current = cart;
    }
  }, [cart]);

  async function applyCartMutation(
    optimisticNext: CartData,
    request: () => Promise<Response>,
    fallbackError: string,
  ) {
    setError(null);
    const seq = ++cartMutationSeqRef.current;
    inFlightCountRef.current += 1;
    cartRef.current = optimisticNext;
    onCartUpdated(optimisticNext);

    try {
      const res = await request();
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        if (seq === cartMutationSeqRef.current) {
          cartRef.current = committedCartRef.current;
          onCartUpdated(committedCartRef.current);
          setError(
            (data as { error?: { message?: string } } | null)?.error?.message ??
              fallbackError,
          );
        }
        return;
      }

      if (isCartData(data)) {
        committedCartRef.current = data;
        if (seq === cartMutationSeqRef.current) {
          cartRef.current = data;
          onCartUpdated(data);
        }
      } else if (seq === cartMutationSeqRef.current) {
        await onCartChanged();
      }
    } catch {
      if (seq === cartMutationSeqRef.current) {
        cartRef.current = committedCartRef.current;
        onCartUpdated(committedCartRef.current);
        setError("Network error while updating cart.");
      }
    } finally {
      inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
    }
  }

  function setQuantity(dishId: string, quantity: number) {
    const base = cartRef.current;
    if (!base) return;
    if (quantity > 50) return;

    const nextItems =
      quantity <= 0
        ? base.items.filter((item) => item.dish_id !== dishId)
        : base.items.map((item) =>
            item.dish_id === dishId
              ? {
                  ...item,
                  quantity,
                  line_total: item.unit_price * quantity,
                }
              : item,
          );

    const optimistic = recomputeCart(base, nextItems);
    void applyCartMutation(
      optimistic,
      () =>
        fetch("/api/cart/items", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            dish_id: dishId,
            quantity: Math.max(0, quantity),
            mode: "set",
          }),
        }),
      "Failed to update cart.",
    );
  }

  function removeDish(dishId: string) {
    const base = cartRef.current;
    if (!base) return;
    const optimistic = recomputeCart(
      base,
      base.items.filter((item) => item.dish_id !== dishId),
    );
    void applyCartMutation(
      optimistic,
      () =>
        fetch(`/api/cart/items/${encodeURIComponent(dishId)}`, {
          method: "DELETE",
        }),
      "Failed to remove item.",
    );
  }

  function clearAll() {
    const base = cartRef.current;
    if (!base) return;
    const optimistic = recomputeCart(base, []);
    void applyCartMutation(
      optimistic,
      () => fetch("/api/cart", { method: "DELETE" }),
      "Failed to clear cart.",
    );
  }

  const budgetTarget = cart?.default_budget ?? user?.defaultBudget ?? 500;
  const grandTotal = cart?.grand_total ?? 0;
  const budgetPct =
    budgetTarget > 0
      ? Math.min(100, Math.round((grandTotal / budgetTarget) * 100))
      : 0;
  const overAmount = Math.max(0, grandTotal - budgetTarget);

  return (
    <aside className="warm-card flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-3xl">
      <div className="flex shrink-0 items-center justify-between border-b border-[#EAE3D9] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[#EA580C]" />
          <h2 className="font-display text-[15px] font-semibold text-[#1C1917]">
            Your Bag
          </h2>
        </div>
        {cart && cart.items.length > 0 ? (
          <button
            type="button"
            onClick={clearAll}
            className="text-xs font-medium text-[#6B625B] transition hover:text-[#DC2626] active:scale-[0.98]"
          >
            Clear Cart
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {!cart || cart.items.length === 0 ? (
          <div className="space-y-5">
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DDD5C9] bg-[#FAF7F2]/80 px-4 py-8 text-center">
              <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#EAE3D9] bg-white text-[#9C9289] shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
                <ShoppingBag className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <p className="text-sm font-semibold text-[#1C1917]">
                Your bag is empty
              </p>
              <p className="mt-1 max-w-[200px] text-xs leading-relaxed text-[#6B625B]">
                Ask Genie for dishes and your itemized receipt will appear here.
              </p>
            </div>

            {user ? (
              <div className="rounded-2xl border border-[#EAE3D9] bg-[#FAF7F2]/60 p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#15803D]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Active Safety Shields
                  </span>
                  <Link
                    href="/profile"
                    className="text-[11px] font-semibold text-[#EA580C] hover:underline"
                  >
                    Edit
                  </Link>
                </div>
                <dl className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B625B]">Diet Rule</dt>
                    <dd className="inline-flex items-center gap-1.5 font-semibold capitalize text-[#1C1917]">
                      <DietMark diet={user.diet} />
                      {user.diet}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B625B]">Blocked Allergens</dt>
                    <dd className="text-right font-medium capitalize text-[#1C1917]">
                      {user.allergens.length > 0
                        ? user.allergens.map((a) => a.replace("_", " ")).join(", ")
                        : "None"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#6B625B]">Default Budget</dt>
                    <dd className="font-mono font-semibold text-[#1C1917]">
                      ₹{user.defaultBudget}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            {cart.restaurant ? (
              <div className="rounded-2xl border border-[#EAE3D9] bg-[#FAF7F2] px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-xs font-semibold text-[#1C1917]">
                    {cart.restaurant.name}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      cart.restaurant.is_open
                        ? "border-[#BBF7D0] bg-[#ECFDF3] text-[#15803D]"
                        : "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
                    }`}
                  >
                    {cart.restaurant.is_open ? "OPEN" : "CLOSED"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#6B625B]">
                  {cart.restaurant.cuisine} ·{" "}
                  <span className="font-mono">
                    {cart.restaurant.distance_km} km
                  </span>
                </p>
              </div>
            ) : null}

            <ul className="divide-y divide-dashed divide-[#DDD5C9]">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="py-3 first:pt-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <DietMark
                        diet={item.jain_friendly ? "jain" : item.veg_type}
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#1C1917]">
                          {item.dish_name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#6B625B]">
                          ₹{item.unit_price} each
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeDish(item.dish_id)}
                      className="shrink-0 rounded-lg p-1 text-[#9C9289] transition hover:bg-[#FEF2F2] hover:text-[#DC2626] active:scale-[0.95]"
                      aria-label={`Remove ${item.dish_name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between pl-5">
                    <div className="inline-flex items-center rounded-full border border-[#EAE3D9] bg-[#FAF7F2] p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setQuantity(item.dish_id, item.quantity - 1)
                        }
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#6B625B] transition hover:bg-white hover:text-[#1C1917] active:scale-[0.92]"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-6 text-center font-mono text-xs font-semibold text-[#1C1917]">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuantity(item.dish_id, item.quantity + 1)
                        }
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[#6B625B] transition hover:bg-white hover:text-[#1C1917] active:scale-[0.92]"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#1C1917]">
                      ₹{item.line_total}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error ? (
          <p className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11px] text-[#DC2626]">
            {error}
          </p>
        ) : null}
      </div>

      {cart && cart.items.length > 0 ? (
        <div className="shrink-0 space-y-3 border-t border-dashed border-[#DDD5C9] bg-[#FAF7F2]/80 px-5 py-4 text-xs">
          {/* Visual Default Budget Meter */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#6B625B]">Budget Meter</span>
              <span
                className={`font-mono font-semibold ${
                  cart.over_default_budget
                    ? "text-[#D97706]"
                    : "text-[#15803D]"
                }`}
              >
                {cart.over_default_budget
                  ? `₹${overAmount} over default budget`
                  : `₹${cart.grand_total} / ₹${budgetTarget}`}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAE3D9]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  cart.over_default_budget ? "bg-[#D97706]" : "bg-[#15803D]"
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          </div>

          {cart.over_default_budget ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] font-medium text-[#D97706]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Over Budget (₹{cart.default_budget} default)
            </div>
          ) : null}
          {cart.requires_high_value_reconfirm ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-[#FED7AA] bg-[#FFF3EB] px-2.5 py-1.5 text-[11px] font-medium text-[#C2410C]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              High-value double-confirm (&gt; ₹2,000)
            </div>
          ) : null}

          <div className="space-y-1.5">
            <div className="flex justify-between text-[#6B625B]">
              <span>Subtotal</span>
              <span className="font-mono text-[#1C1917]">₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-[#6B625B]">
              <span>Delivery Fee</span>
              <span className="font-mono font-semibold text-[#15803D]">
                {cart.delivery_fee === 0 ? "FREE" : `₹${cart.delivery_fee}`}
              </span>
            </div>
            {cart.estimated_eta_minutes !== null ? (
              <div className="flex justify-between text-[#6B625B]">
                <span>Est. ETA</span>
                <span className="font-mono text-[#1C1917]">
                  {cart.estimated_eta_minutes} mins
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between border-t border-dashed border-[#DDD5C9] pt-2.5 text-sm font-semibold text-[#1C1917]">
            <span>Grand Total</span>
            <span className="font-mono text-base">₹{cart.grand_total}</span>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
