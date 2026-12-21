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
    <div className="min-h-screen bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Your Orders
          </h1>
          {hasActiveOrder ? (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
              Live updates every 5s
            </span>
          ) : null}
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading orders...</p>
        ) : !user ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Please{" "}
            <Link href="/login" className="font-medium text-emerald-700 hover:underline">
              log in
            </Link>{" "}
            to view and track your orders.
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No orders yet.{" "}
            <Link href="/" className="font-medium text-emerald-700 hover:underline">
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
                onOrderUpdated={loadOrders}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
