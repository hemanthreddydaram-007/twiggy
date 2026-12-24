"use client";

import type { UIMessage } from "ai";
import {
  ArrowLeftRight,
  ArrowRight,
  Loader2,
  MessageSquarePlus,
  Package,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AuthForm } from "./AuthForm";
import { AuthHeroShell } from "./AuthHeroShell";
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

function orderStatusDotClass(status: string): string {
  if (status === "DELIVERED") return "bg-[#15803D]";
  if (status === "CANCELLED") return "bg-[#DC2626]/65";
  return "bg-[#D97706] animate-pulse";
}

export function GenieWorkspace() {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState("new-0");
  const [loadedMessages, setLoadedMessages] = useState<UIMessage[]>([]);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [switchingAccount, setSwitchingAccount] = useState(false);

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
    setSessionError(null);
    const prevSessions = sessions;
    const wasActive = activeSessionId === id;
    const prevActiveId = activeSessionId;
    const prevChatKey = chatKey;
    const prevMessages = loadedMessages;

    setSessions((curr) => curr.filter((s) => s.id !== id));
    if (wasActive) {
      setActiveSessionId(null);
      setChatKey(`new-${Date.now()}`);
      setLoadedMessages([]);
    }

    try {
      const res = await fetch(`/api/chat/sessions/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setSessions(prevSessions);
        if (wasActive) {
          setActiveSessionId(prevActiveId);
          setChatKey(prevChatKey);
          setLoadedMessages(prevMessages);
        }
        setSessionError("Could not delete conversation. Restored.");
      }
    } catch {
      setSessions(prevSessions);
      if (wasActive) {
        setActiveSessionId(prevActiveId);
        setChatKey(prevChatKey);
        setLoadedMessages(prevMessages);
      }
      setSessionError("Network error while deleting conversation.");
    }
  }

  function startNewChat() {
    setActiveSessionId(null);
    setChatKey(`new-${Date.now()}`);
    setLoadedMessages([]);
  }

  async function switchAccount() {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      setSessions([]);
      setCart(null);
      setOrders([]);
      setActiveSessionId(null);
      setLoadedMessages([]);
      setSessionError(null);
    } finally {
      setSwitchingAccount(false);
    }
  }

  if (loadingAuth) {
    return (
      <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
        <Navbar user={null} />
        <main className="mx-auto flex max-w-md flex-1 items-center justify-center px-4 py-24 text-sm text-[#6B625B]">
          Loading Twiggy Genie...
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
        <Navbar user={null} />
        <AuthHeroShell>
          <AuthForm mode="login" onSuccess={() => void loadAuthenticatedState()} />
        </AuthHeroShell>
      </div>
    );
  }

  const initial = (user.name.trim()[0] ?? "U").toUpperCase();

  return (
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2] lg:h-dvh lg:overflow-hidden">
      <Navbar user={user} />
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-[minmax(0,1fr)] gap-4 p-3 sm:p-4 lg:min-h-0 lg:grid-cols-[260px_minmax(0,1fr)_320px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <aside className="flex min-h-0 min-w-0 flex-col gap-3.5 lg:h-full lg:overflow-y-auto lg:pr-0.5">
          {/* Compact User Greeting Strip */}
          <div className="flex items-center gap-2.5 px-1">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#FED7AA] bg-[#FFF3EB] font-display text-sm font-semibold text-[#C2410C]">
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="truncate text-sm font-semibold text-[#1C1917]">
                  {user.name}
                </div>
                <button
                  type="button"
                  disabled={switchingAccount}
                  onClick={() => void switchAccount()}
                  title="Log out and switch account"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#EAE3D9] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#6B625B] transition hover:border-[#FED7AA] hover:bg-[#FFF3EB] hover:text-[#C2410C] active:scale-[0.98] disabled:opacity-60"
                >
                  {switchingAccount ? (
                    <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  ) : (
                    <ArrowLeftRight className="h-2.5 w-2.5" />
                  )}
                  Switch
                </button>
              </div>
              {user.allergens.length > 0 ? (
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {user.allergens.map((a) => (
                    <span
                      key={a}
                      className="rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0 text-[10px] font-medium capitalize text-[#D97706]"
                    >
                      No {a.replace("_", " ")}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-[#9C9289]">
                  No blocked allergens
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#EA580C] px-3.5 py-2.5 text-xs font-semibold text-white shadow-[0_2px_10px_rgba(234,88,12,0.22)] transition hover:-translate-y-[1px] hover:bg-[#C2410C] active:scale-[0.98] active:translate-y-0"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>

          {/* Flat Conversations List */}
          <div className="min-w-0 px-0.5">
            <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9C9289]">
              Conversations
            </div>
            {sessionError ? (
              <p className="mx-1 mb-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2 py-1 text-[11px] text-[#DC2626]">
                {sessionError}
              </p>
            ) : null}
            <div className="max-h-60 space-y-0.5 overflow-y-auto pr-0.5 lg:max-h-72">
              {sessions.length === 0 ? (
                <p className="px-2 py-2 text-xs text-[#9C9289]">
                  No saved chats yet.
                </p>
              ) : (
                sessions.map((s) => {
                  const active = activeSessionId === s.id;
                  return (
                    <div
                      key={s.id}
                      className={`group flex items-center justify-between gap-1 rounded-r-lg rounded-l-sm border-l-2 px-2 py-1.5 text-xs transition ${
                        active
                          ? "border-[#EA580C] bg-[#FFF3EB] font-medium text-[#1C1917]"
                          : "border-transparent text-[#6B625B] hover:bg-[#F4EFE7] hover:text-[#1C1917]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void openSession(s.id)}
                        className="min-w-0 flex-1 truncate text-left"
                      >
                        {s.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeSession(s.id)}
                        className="shrink-0 rounded p-0.5 text-[#9C9289] opacity-70 transition hover:bg-[#FEF2F2] hover:text-[#DC2626] sm:opacity-0 sm:group-hover:opacity-100"
                        aria-label="Delete chat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Compact Recent Orders */}
          <div className="mt-auto min-w-0 border-t border-[#EAE3D9] pt-3">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9C9289]">
                <Package className="h-3 w-3" />
                Recent Orders
              </span>
              <Link
                href="/orders"
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#EA580C] hover:text-[#C2410C] hover:underline"
              >
                View all
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="space-y-1.5">
              {orders.slice(0, 3).length === 0 ? (
                <p className="px-2 py-1 text-xs text-[#9C9289]">
                  No orders yet.
                </p>
              ) : (
                orders.slice(0, 3).map((o) => (
                  <Link
                    key={o.id}
                    href="/orders"
                    className="block rounded-xl border border-[#EAE3D9] bg-white px-3 py-2 text-xs transition hover:border-[#FED7AA] hover:bg-[#FFF3EB]/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-medium text-[#1C1917]">
                        {o.restaurant?.name ?? o.restaurant_id}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold text-[#6B625B]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${orderStatusDotClass(o.status)}`}
                        />
                        {o.status === "OUT_FOR_DELIVERY"
                          ? "EN ROUTE"
                          : o.status}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#6B625B]">
                      ₹{o.grand_total} · {o.items.length} item
                      {o.items.length === 1 ? "" : "s"}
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

        <CartPanel
          cart={cart}
          user={user}
          onCartUpdated={setCart}
          onCartChanged={refreshCart}
        />
      </main>
    </div>
  );
}
