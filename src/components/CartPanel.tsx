"use client";

import {
  AlertTriangle,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useState } from "react";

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

export function CartPanel({
  cart,
  onCartChanged,
}: {
  cart: CartData | null;
  onCartChanged: () => Promise<void>;
}) {
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setQuantity(dishId: string, quantity: number) {
    setError(null);
    setBusyDishId(dishId);
    try {
      const res = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dish_id: dishId, quantity, mode: "set" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error?.message ?? "Failed to update cart.");
      }
      await onCartChanged();
    } finally {
      setBusyDishId(null);
    }
  }

  async function removeDish(dishId: string) {
    setError(null);
    setBusyDishId(dishId);
    try {
      await fetch(`/api/cart/items/${encodeURIComponent(dishId)}`, {
        method: "DELETE",
      });
      await onCartChanged();
    } finally {
      setBusyDishId(null);
    }
  }

  async function clearAll() {
    setError(null);
    setClearing(true);
    try {
      await fetch("/api/cart", { method: "DELETE" });
      await onCartChanged();
    } finally {
      setClearing(false);
    }
  }

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-orange-500" />
          <h2 className="text-sm font-semibold text-slate-900">Your Cart</h2>
        </div>
        {cart && cart.items.length > 0 ? (
          <button
            type="button"
            disabled={clearing}
            onClick={clearAll}
            className="text-xs font-medium text-slate-500 hover:text-red-600 disabled:opacity-50"
          >
            Clear Cart
          </button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {!cart || cart.items.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center text-center text-slate-400">
            <ShoppingBag className="mb-2 h-8 w-8 opacity-40" />
            <p className="text-xs font-medium">Cart is empty</p>
            <p className="mt-1 text-[11px]">
              Ask Genie to find dishes and build your order.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.restaurant ? (
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-slate-900">
                    {cart.restaurant.name}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      cart.restaurant.is_open
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {cart.restaurant.is_open ? "OPEN" : "CLOSED"}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {cart.restaurant.cuisine} · {cart.restaurant.distance_km} km
                </p>
              </div>
            ) : null}

            <ul className="divide-y divide-slate-100">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-900">
                        {item.dish_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        ₹{item.unit_price} each
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyDishId === item.dish_id}
                      onClick={() => removeDish(item.dish_id)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      aria-label={`Remove ${item.dish_name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-lg border border-slate-200">
                      <button
                        type="button"
                        disabled={busyDishId === item.dish_id}
                        onClick={() => setQuantity(item.dish_id, item.quantity - 1)}
                        className="px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-6 text-center text-xs font-semibold text-slate-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busyDishId === item.dish_id}
                        onClick={() => setQuantity(item.dish_id, item.quantity + 1)}
                        className="px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-semibold text-slate-900">
                      ₹{item.line_total}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error ? (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-700">
            {error}
          </p>
        ) : null}
      </div>

      {cart && cart.items.length > 0 ? (
        <div className="shrink-0 space-y-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
          {cart.over_default_budget ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Over Budget (₹{cart.default_budget} default)
            </div>
          ) : null}
          {cart.requires_high_value_reconfirm ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-[11px] font-medium text-orange-800">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              &gt; ₹2,000 High-Value Double-Confirm
            </div>
          ) : null}
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span>₹{cart.subtotal}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Delivery Fee</span>
            <span className="font-medium text-emerald-700">FREE</span>
          </div>
          {cart.estimated_eta_minutes !== null ? (
            <div className="flex justify-between text-slate-600">
              <span>Est. ETA</span>
              <span>{cart.estimated_eta_minutes} mins</span>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-semibold text-slate-900">
            <span>Grand Total</span>
            <span>₹{cart.grand_total}</span>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
