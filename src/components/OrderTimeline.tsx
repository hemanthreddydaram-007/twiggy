"use client";

import { CheckCircle2, MapPin, XCircle } from "lucide-react";
import { useState } from "react";

export interface OrderData {
  id: string;
  restaurant_id: string;
  restaurant?: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
  };
  status: string;
  status_history: Array<{ status: string; at: string; reason?: string }>;
  subtotal: number;
  delivery_fee: number;
  grand_total: number;
  delivery_address: string;
  eta_minutes: number;
  placed_at: string;
  updated_at: string;
  items: Array<{
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
}

const STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

const STAGE_LABELS: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for Delivery",
  DELIVERED: "Delivered",
};

export function OrderTimeline({
  order,
  onOrderUpdated,
}: {
  order: OrderData;
  onOrderUpdated: () => Promise<void>;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCancelled = order.status === "CANCELLED";
  const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
  const currentIndex = STAGES.indexOf(order.status as (typeof STAGES)[number]);
  const historyMap = new Map(order.status_history.map((h) => [h.status, h.at]));

  async function handleCancel() {
    setError(null);
    setCancelling(true);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.id)}/cancel`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "Cancelled by user" }),
        },
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data?.error?.message ?? "Could not cancel order.");
      }
      await onOrderUpdated();
    } finally {
      setCancelling(false);
    }
  }

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              {order.restaurant?.name ?? order.restaurant_id}
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isCancelled
                  ? "bg-red-100 text-red-700"
                  : order.status === "DELIVERED"
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-orange-100 text-orange-700"
              }`}
            >
              {order.status}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-slate-500">{order.id}</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            {order.delivery_address} · ETA {order.eta_minutes} mins
          </p>
        </div>
        <div className="text-right">
          <div className="text-lg font-semibold text-slate-900">
            ₹{order.grand_total}
          </div>
          <div className="text-xs text-slate-500">
            {new Date(order.placed_at).toLocaleString()}
          </div>
          {canCancel ? (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-60"
            >
              <XCircle className="h-3.5 w-3.5" />
              {cancelling ? "Cancelling..." : "Cancel Order"}
            </button>
          ) : null}
        </div>
      </div>

      {isCancelled ? (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <XCircle className="h-4 w-4 shrink-0" />
          Order cancelled{" "}
          {historyMap.get("CANCELLED")
            ? `at ${new Date(historyMap.get("CANCELLED")!).toLocaleTimeString()}`
            : ""}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-5 gap-2">
          {STAGES.map((stage, idx) => {
            const done = currentIndex >= idx;
            const at = historyMap.get(stage);
            return (
              <div key={stage} className="flex flex-col items-center text-center">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold ${
                    done
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-300 bg-white text-slate-400"
                  }`}
                >
                  {done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                </div>
                <span
                  className={`mt-1.5 text-[11px] font-medium ${
                    done ? "text-slate-900" : "text-slate-400"
                  }`}
                >
                  {STAGE_LABELS[stage]}
                </span>
                {at ? (
                  <span className="text-[10px] text-slate-500">
                    {new Date(at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/60 px-3">
        {order.items.map((item) => (
          <li
            key={item.dish_id}
            className="flex items-center justify-between py-2 text-xs"
          >
            <span className="text-slate-700">
              {item.quantity} × {item.dish_name}
            </span>
            <span className="font-medium text-slate-900">₹{item.line_total}</span>
          </li>
        ))}
      </ul>

      {error ? (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </article>
  );
}
