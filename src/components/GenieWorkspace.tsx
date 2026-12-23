"use client";

import type { UIMessage } from "ai";
import { MessageSquarePlus, Package, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthForm } from "./AuthForm";
import { CartPanel, type CartData } from "./CartPanel";
import { ChatPane } from "./ChatPane";
import { Navbar, type ClientUser } from "./Navbar";
import type { OrderData } from "./OrderTimeline";

interface ChatSessionSummary {
  id: string;
  title: string;
  updatedAt: string;
}

const TERMINAL_STATUSES = new Set(["DELIVERED", "CANCELLED"]);

export function GenieWorkspace() {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState("new-0");
  const [loadedMessages, setLoadedMessages] = useState<UIMessage[]>([]);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);

  const refreshCart = useCallback(async () => {
    const res = await fetch("/api/cart", { cache: "no-store" });
    if (res.ok) {
      setCart(await res.json());
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    const res = await fetch("/api/chat/sessions", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setSessions(data.sessions ?? []);
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    const res = await fetch("/api/orders", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders ?? []);
    }
  }, []);

  const loadAuthenticatedState = useCallback(async () => {
    setLoadingAuth(true);
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        return;
      }
      const data = await res.json();
      setUser(data.user);
      await Promise.all([refreshSessions(), refreshCart(), refreshOrders()]);
    } finally {
      setLoadingAuth(false);
    }
  }, [refreshCart, refreshOrders, refreshSessions]);

  useEffect(() => {
    void loadAuthenticatedState();
  }, [loadAuthenticatedState]);

  const hasActiveOrder = orders.some((o) => !TERMINAL_STATUSES.has(o.status));
  useEffect(() => {
    if (!user || !hasActiveOrder) return;
    const timer = setInterval(() => {
      void refreshOrders();
    }, 5000);
    return () => clearInterval(timer);
  }, [user, hasActiveOrder, refreshOrders]);

  async function openSession(id: string) {
    const res = await fetch(`/api/chat/sessions/${encodeURIComponent(id)}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    const mapped: UIMessage[] = (data.messages ?? []).map(
      (m: {
        id: string;
        role: "user" | "assistant" | "system";
        content: string;
        partsJson: UIMessage["parts"] | null;
      }) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        parts:
          Array.isArray(m.partsJson) && m.partsJson.length > 0
            ? m.partsJson
            : [{ type: "text", text: m.content }],
      }),
    );
    setActiveSessionId(id);
    setChatKey(id);
    setLoadedMessages(mapped);
  }

  async function removeSession(id: string) {
    await fetch(`/api/chat/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setChatKey(`new-${Date.now()}`);
      setLoadedMessages([]);
    }
    await refreshSessions();
  }

  function startNewChat() {
    setActiveSessionId(null);
    setChatKey(`new-${Date.now()}`);
    setLoadedMessages([]);
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar user={null} />
        <main className="mx-auto flex max-w-md justify-center px-4 py-24 text-sm text-slate-500">
          Loading Twiggy Genie...
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Navbar user={null} />
        <main className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-12 md:grid-cols-2">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Server-enforced diet &amp; allergen guardrails
            </span>
            <h1 className="text-4xl font-bold tracking-tight text-slate-900">
              Order food safely with{" "}
              <span className="text-emerald-600">Twiggy Genie</span>
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Chat naturally across 120 restaurants and 3,000 dishes. Every action
              runs through our authenticated MCP server with hard diet checks,
              allergen blocking, prompt-injection redaction, and explicit order
              confirmation.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <AuthForm mode="login" onSuccess={() => void loadAuthenticatedState()} />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 lg:h-dvh lg:overflow-hidden">
      <Navbar user={user} />
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-[minmax(0,1fr)] gap-4 p-4 lg:min-h-0 lg:grid-cols-[260px_minmax(0,1fr)_300px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <aside className="flex min-h-0 min-w-0 flex-col gap-3 lg:h-full lg:overflow-y-auto lg:pr-0.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-sm font-semibold text-slate-900">
              {user.name}
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                {user.city}
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">
                {user.diet}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                ₹{user.defaultBudget}
              </span>
            </div>
            {user.allergens.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {user.allergens.map((a) => (
                  <span
                    key={a}
                    className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-medium text-orange-700 ring-1 ring-orange-200"
                  >
                    no {a}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>

          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Chats
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {sessions.length === 0 ? (
                <p className="px-1 py-2 text-xs text-slate-400">
                  No saved chats yet.
                </p>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.id}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs ${
                      activeSessionId === s.id
                        ? "bg-emerald-50 font-medium text-emerald-800"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void openSession(s.id)}
                      className="flex-1 truncate text-left"
                    >
                      {s.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeSession(s.id)}
                      className="rounded p-0.5 text-slate-400 opacity-60 hover:text-red-600 group-hover:opacity-100"
                      aria-label="Delete chat"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <Package className="h-3.5 w-3.5" />
                Recent Orders
              </span>
              <Link
                href="/orders"
                className="text-[11px] font-medium text-emerald-700 hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="space-y-1.5">
              {orders.slice(0, 3).length === 0 ? (
                <p className="px-1 py-1 text-xs text-slate-400">No orders yet.</p>
              ) : (
                orders.slice(0, 3).map((o) => (
                  <Link
                    key={o.id}
                    href="/orders"
                    className="block rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs transition hover:border-emerald-200"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-slate-800">
                        {o.restaurant?.name ?? o.restaurant_id}
                      </span>
                      <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {o.status}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      ₹{o.grand_total} · {o.items.length} item(s)
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </aside>

        <div className="flex min-h-[540px] min-w-0 flex-col lg:h-full lg:min-h-0 lg:overflow-hidden">
          <ChatPane
            key={chatKey}
            user={user}
            sessionId={activeSessionId}
            initialMessages={loadedMessages}
            onSessionCreated={(id) => {
              setActiveSessionId(id);
              void refreshSessions();
            }}
            onCartMutated={refreshCart}
            onTurnFinished={async (opts) => {
              await Promise.all([
                ...(opts?.skipCartRefresh ? [] : [refreshCart()]),
                refreshOrders(),
                refreshSessions(),
              ]);
            }}
          />
        </div>

        <CartPanel cart={cart} onCartChanged={refreshCart} />
      </main>
    </div>
  );
}
