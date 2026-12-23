"use client";

import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { CheckCircle2, Send, ShieldAlert, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, type FormEvent } from "react";
import { MessageText } from "./MessageText";
import type { ClientUser } from "./Navbar";
import { ToolTraceCard } from "./ToolTraceCard";

interface PendingConfirmation {
  confirmationId: string;
  grandTotal: number;
  deliveryAddress: string;
  etaMinutes: number;
  warning?: string;
  isHighValueSecondStep: boolean;
}

function getPendingConfirmation(
  messages: UIMessage[],
): PendingConfirmation | null {
  let latestPreview: {
    confirmationId: string;
    grandTotal: number;
    deliveryAddress: string;
    etaMinutes: number;
    warning?: string;
    index: number;
  } | null = null;
  let highValueChallengeCode = false;
  let placedAfterPreview = false;

  messages.forEach((msg, msgIdx) => {
    if (!Array.isArray(msg.parts)) return;
    for (const part of msg.parts) {
      if (
        part.type !== "tool-invocation" ||
        part.toolInvocation.state !== "result"
      ) {
        continue;
      }
      const { toolName, result } = part.toolInvocation;
      if (!result || typeof result !== "object") continue;
      const obj = result as Record<string, unknown>;

      if (toolName === "preview_order" && typeof obj.confirmation_id === "string") {
        latestPreview = {
          confirmationId: obj.confirmation_id,
          grandTotal: Number(obj.grand_total ?? 0),
          deliveryAddress: String(obj.delivery_address ?? ""),
          etaMinutes: Number(obj.estimated_eta_minutes ?? 0),
          warning: typeof obj.warning === "string" ? obj.warning : undefined,
          index: msgIdx,
        };
        highValueChallengeCode = false;
        placedAfterPreview = false;
      } else if (toolName === "place_order" && latestPreview) {
        if (obj.status === "PLACED" || typeof obj.id === "string") {
          placedAfterPreview = true;
        } else if (
          obj.error_code === "HIGH_VALUE_RECONFIRM_REQUIRED" &&
          obj.details &&
          typeof (obj.details as Record<string, unknown>).reconfirm_code ===
            "string"
        ) {
          highValueChallengeCode = true;
        }
      }
    }
  });

  if (!latestPreview || placedAfterPreview) {
    return null;
  }

  const p = latestPreview as {
    confirmationId: string;
    grandTotal: number;
    deliveryAddress: string;
    etaMinutes: number;
    warning?: string;
  };

  return {
    confirmationId: p.confirmationId,
    grandTotal: p.grandTotal,
    deliveryAddress: p.deliveryAddress,
    etaMinutes: p.etaMinutes,
    warning: p.warning,
    isHighValueSecondStep: highValueChallengeCode,
  };
}

const CART_MUTATING_TOOLS = new Set(["add_to_cart", "preview_order", "place_order"]);

function collectCompletedCartToolIds(messages: UIMessage[]): string[] {
  const ids: string[] = [];
  for (const msg of messages) {
    if (!Array.isArray(msg.parts)) continue;
    for (const part of msg.parts) {
      if (
        part.type === "tool-invocation" &&
        part.toolInvocation.state === "result" &&
        CART_MUTATING_TOOLS.has(part.toolInvocation.toolName) &&
        part.toolInvocation.toolCallId
      ) {
        ids.push(part.toolInvocation.toolCallId);
      }
    }
  }
  return ids;
}

export function ChatPane({
  user,
  sessionId,
  initialMessages,
  onSessionCreated,
  onCartMutated,
  onTurnFinished,
}: {
  user: ClientUser;
  sessionId: string | null;
  initialMessages: UIMessage[];
  onSessionCreated: (id: string) => void;
  onCartMutated: () => Promise<void>;
  onTurnFinished: (opts?: { skipCartRefresh?: boolean }) => Promise<void>;
}) {
  const sessionIdRef = useRef<string | null>(sessionId);
  const syncedToolCallIdsRef = useRef<Set<string> | null>(null);
  if (syncedToolCallIdsRef.current === null) {
    // Seed historical tool calls so reopening a saved chat does not fire GET /api/cart.
    syncedToolCallIdsRef.current = new Set(collectCompletedCartToolIds(initialMessages));
  }
  const cartSyncedInTurnRef = useRef(false);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  const {
    messages,
    input,
    handleInputChange,
    handleSubmit,
    append,
    isLoading,
    error,
  } = useChat({
    api: "/api/chat",
    initialMessages,
    body: sessionId ? { sessionId } : undefined,
    onResponse: (res) => {
      const headerId = res.headers.get("X-Chat-Session-Id");
      if (headerId && headerId !== sessionIdRef.current) {
        sessionIdRef.current = headerId;
        onSessionCreated(headerId);
      }
    },
    onFinish: async () => {
      const skipCartRefresh = cartSyncedInTurnRef.current;
      cartSyncedInTurnRef.current = false;
      await onTurnFinished({ skipCartRefresh });
    },
  });

  useEffect(() => {
    const synced = syncedToolCallIdsRef.current!;
    let foundNew = false;
    for (const id of collectCompletedCartToolIds(messages)) {
      if (!synced.has(id)) {
        synced.add(id);
        foundNew = true;
      }
    }
    if (foundNew) {
      cartSyncedInTurnRef.current = true;
      void onCartMutated();
    }
  }, [messages, onCartMutated]);

  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const pendingConfirm = useMemo(
    () => getPendingConfirmation(messages),
    [messages],
  );

  const quickPrompts = [
    `Order something spicy under ₹300 in 30 mins`,
    `Show me safe dinner options in ${user.city}`,
    `Track my latest order`,
  ];

  async function onFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    cartSyncedInTurnRef.current = false;
    handleSubmit(e, {
      body: sessionIdRef.current ? { sessionId: sessionIdRef.current } : undefined,
    });
  }

  async function handleConfirmOrder(pending: PendingConfirmation) {
    if (isLoading) return;
    cartSyncedInTurnRef.current = false;
    await append(
      {
        role: "user",
        content: pending.isHighValueSecondStep
          ? "Yes, I reconfirm placing this high-value order above ₹2,000."
          : "Yes, please confirm and place this order.",
      },
      {
        body: {
          ...(sessionIdRef.current ? { sessionId: sessionIdRef.current } : {}),
          confirmedConfirmationId: pending.confirmationId,
        },
      },
    );
  }

  return (
    <section className="flex h-full min-h-[540px] min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:min-h-0">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-600" />
          <h1 className="text-sm font-semibold text-slate-900">Genie</h1>
        </div>
        <span className="text-[11px] text-slate-500">
          {user.diet} · {user.allergens.length > 0 ? `no ${user.allergens.join(", ")}` : "no allergens"} · ₹{user.defaultBudget} budget
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-md flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-emerald-600 text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              Hi {user.name.split(" ")[0]}, what are you craving?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              I enforce your {user.diet} diet and allergen rules server-side over MCP and always ask before placing an order.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    cartSyncedInTurnRef.current = false;
                    void append(
                      { role: "user", content: prompt },
                      {
                        body: sessionIdRef.current
                          ? { sessionId: sessionIdRef.current }
                          : undefined,
                      },
                    );
                  }}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            const parts =
              Array.isArray(msg.parts) && msg.parts.length > 0
                ? msg.parts
                : msg.content
                  ? [{ type: "text" as const, text: msg.content }]
                  : [];

            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] space-y-2 ${
                    isUser
                      ? "rounded-2xl rounded-tr-sm bg-emerald-600 px-4 py-2.5 text-sm text-white"
                      : "w-full max-w-[90%]"
                  }`}
                >
                  {parts.map((part, idx) => {
                    if (part.type === "tool-invocation") {
                      return (
                        <ToolTraceCard
                          key={part.toolInvocation.toolCallId || idx}
                          invocation={part.toolInvocation}
                        />
                      );
                    }
                    if (part.type === "text" && part.text.trim()) {
                      return (
                        <div
                          key={idx}
                          className={
                            isUser
                              ? ""
                              : "rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800"
                          }
                        >
                          <MessageText
                            text={part.text}
                            variant={isUser ? "user" : "assistant"}
                          />
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>
              </div>
            );
          })
        )}

        {isLoading ? (
          <div className="text-xs text-slate-400">Genie is working...</div>
        ) : null}
        <div ref={endRef} />
      </div>

      {pendingConfirm && !isLoading ? (
        <div
          className={`mx-4 mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
            pendingConfirm.isHighValueSecondStep
              ? "border-orange-300 bg-orange-50"
              : "border-emerald-200 bg-emerald-50"
          }`}
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              {pendingConfirm.isHighValueSecondStep ? (
                <ShieldAlert className="h-4 w-4 text-orange-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span>
                ₹{pendingConfirm.grandTotal} · ETA {pendingConfirm.etaMinutes} mins
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-600">
              Deliver to: {pendingConfirm.deliveryAddress}
            </p>
            {pendingConfirm.warning ? (
              <p className="text-[11px] font-medium text-orange-700">
                {pendingConfirm.warning}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => handleConfirmOrder(pendingConfirm)}
            className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition ${
              pendingConfirm.isHighValueSecondStep
                ? "bg-orange-600 hover:bg-orange-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {pendingConfirm.isHighValueSecondStep
              ? `Yes, Confirm High-Value Order (₹${pendingConfirm.grandTotal})`
              : "Yes, Confirm Order"}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error.message || "Something went wrong while chatting with Genie."}
        </p>
      ) : null}

      <form
        onSubmit={onFormSubmit}
        className="flex shrink-0 items-center gap-2 border-t border-slate-100 p-3"
      >
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="Ask Genie to find dishes, edit cart, or track orders..."
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
        />
        <button
          type="submit"
          disabled={isLoading || !input.trim()}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-50"
          aria-label="Send message"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
