"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Navbar, type ClientUser } from "@/components/Navbar";
import { OrderTimeline, type OrderData } from "@/components/OrderTimeline";

const TERMINAL_STATUSES = new Set(["DELIVERED", "CANCELLED"]);

export default function OrdersPage() {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    const res = await fetch("/api/orders", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders ?? []);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
          await loadOrders();
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [loadOrders]);

  const hasActiveOrder = orders.some((o) => !TERMINAL_STATUSES.has(o.status));
  useEffect(() => {
    if (!user || !hasActiveOrder) return;
    const timer = setInterval(() => {
      void loadOrders();
    }, 5000);
    return () => clearInterval(timer);
  }, [user, hasActiveOrder, loadOrders]);

  return (
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:py-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1917] sm:text-4xl">
              Your Orders
            </h1>
            <p className="mt-1 text-sm text-[#6B625B]">
              Track live preparation stages and cancel orders before cooking starts.
            </p>
          </div>
          {hasActiveOrder ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FED7AA] bg-[#FFF3EB] px-3 py-1 text-xs font-semibold text-[#C2410C]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#EA580C]" />
              Live updates every 5s
            </span>
          ) : null}
        </div>

        {loading ? (
          <p className="text-sm text-[#6B625B]">Loading orders...</p>
        ) : !user ? (
          <div className="warm-card rounded-3xl p-6 text-sm text-[#6B625B]">
            Please{" "}
            <Link
              href="/login"
              className="font-semibold text-[#EA580C] hover:underline"
            >
              log in
            </Link>{" "}
            to view and track your orders.
          </div>
        ) : orders.length === 0 ? (
          <div className="warm-card rounded-3xl p-10 text-center text-sm text-[#6B625B]">
            No orders yet.{" "}
            <Link
              href="/"
              className="font-semibold text-[#EA580C] hover:underline"
            >
              Chat with Genie
            </Link>{" "}
            to place your first order.
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <OrderTimeline
                key={order.id}
                order={order}
                onOrderUpdated={(updated) => {
                  if (updated) {
                    setOrders((prev) =>
                      prev.map((o) => (o.id === updated.id ? updated : o)),
                    );
                    return;
                  }
                  return loadOrders();
                }}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
