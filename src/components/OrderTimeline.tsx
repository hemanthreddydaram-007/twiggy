"use client";

import { Check, Loader2, MapPin, XCircle } from "lucide-react";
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
  onOrderUpdated: (updated?: OrderData) => Promise<void> | void;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCancelled = order.status === "CANCELLED";
  const isDelivered = order.status === "DELIVERED";
  const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
  const currentIndex = STAGES.indexOf(order.status as (typeof STAGES)[number]);
  const historyMap = new Map(order.status_history.map((h) => [h.status, h.at]));
  const progressPct =
    currentIndex >= 0 ? (currentIndex / (STAGES.length - 1)) * 100 : 0;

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
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          (data as { error?: { message?: string } } | null)?.error?.message ??
            "Could not cancel order.",
        );
        await onOrderUpdated();
        return;
      }
      if (data && typeof (data as OrderData).id === "string") {
        await onOrderUpdated(data as OrderData);
      } else {
        await onOrderUpdated();
      }
    } finally {
      setCancelling(false);
    }
  }

  return (
    <article className="warm-card overflow-hidden rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-dashed border-[#DDD5C9] pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              {order.restaurant?.name ?? order.restaurant_id}
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide ${
                isCancelled
                  ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
                  : isDelivered
                    ? "border-[#BBF7D0] bg-[#ECFDF3] text-[#15803D]"
                    : "border-[#FED7AA] bg-[#FFF3EB] text-[#C2410C]"
              }`}
            >
              {order.status}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-[#9C9289]">{order.id}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-[#6B625B]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#9C9289]" />
            <span>{order.delivery_address}</span>
            <span className="text-[#9C9289]">·</span>
            <span className="font-mono">ETA {order.eta_minutes} mins</span>
          </p>
        </div>

        <div className="text-left sm:text-right">
          <div className="font-mono text-xl font-semibold text-[#1C1917]">
            ₹{order.grand_total}
          </div>
          <div className="text-xs text-[#9C9289]">
            {new Date(order.placed_at).toLocaleString()}
          </div>
          {canCancel ? (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancel}
              className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-3 py-1 text-xs font-semibold text-[#DC2626] transition hover:bg-[#FEE2E2] active:scale-[0.98] disabled:opacity-60"
            >
              {cancelling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              {cancelling ? "Cancelling..." : "Cancel Order"}
            </button>
          ) : null}
        </div>
      </div>

      {isCancelled ? (
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
          <XCircle className="h-4 w-4 shrink-0" />
          Order cancelled{" "}
          {historyMap.get("CANCELLED")
            ? `at ${new Date(historyMap.get("CANCELLED")!).toLocaleTimeString()}`
            : ""}
        </div>
      ) : (
        <div className="relative mt-6 pb-1">
          {/* Connecting track behind stepper dots */}
          <div
            className="absolute left-[10%] right-[10%] top-[14px] h-[2px] rounded-full bg-[#EAE3D9]"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-[#15803D] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="relative grid grid-cols-5 gap-1 sm:gap-2">
            {STAGES.map((stage, idx) => {
              const isCompleted =
                currentIndex > idx || (isDelivered && idx === STAGES.length - 1);
              const isActive = !isDelivered && currentIndex === idx;
              const at = historyMap.get(stage);

              return (
                <div
                  key={stage}
                  className="flex min-w-0 flex-col items-center text-center"
                >
                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 font-mono text-[11px] font-semibold transition ${
                      isCompleted
                        ? "border-[#15803D] bg-[#15803D] text-white"
                        : isActive
                          ? "border-[#EA580C] bg-[#FFF3EB] text-[#EA580C] ring-4 ring-[#EA580C]/15"
                          : "border-[#EAE3D9] bg-white text-[#9C9289]"
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
                    ) : isActive ? (
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[#EA580C]" />
                    ) : (
                      idx + 1
                    )}
                  </div>
                  <span
                    className={`mt-2 text-[10px] leading-tight sm:text-[11px] ${
                      isCompleted || isActive
                        ? "font-semibold text-[#1C1917]"
                        : "font-medium text-[#9C9289]"
                    }`}
                  >
                    {STAGE_LABELS[stage]}
                  </span>
                  {at ? (
                    <span className="mt-0.5 font-mono text-[9px] text-[#9C9289] sm:text-[10px]">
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
        </div>
      )}

      <ul className="mt-5 divide-y divide-dashed divide-[#DDD5C9] rounded-2xl border border-[#EAE3D9] bg-[#FAF7F2]/80 px-4">
        {order.items.map((item) => (
          <li
            key={item.dish_id}
            className="flex items-center justify-between gap-2 py-2.5 text-xs"
          >
            <span className="min-w-0 truncate text-[#1C1917]">
              <span className="font-mono text-[#6B625B]">{item.quantity} ×</span>{" "}
              {item.dish_name}
            </span>
            <span className="shrink-0 font-mono font-semibold text-[#1C1917]">
              ₹{item.line_total}
            </span>
          </li>
        ))}
      </ul>

      {error ? (
        <p className="mt-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
          {error}
        </p>
      ) : null}
    </article>
  );
}
