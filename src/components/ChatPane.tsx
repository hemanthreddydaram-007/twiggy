"use client";

import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "ai";
import { ArrowUp, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { BrandEmblem } from "./DietMark";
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
  const [sendingPrompt, setSendingPrompt] = useState(false);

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
      setSendingPrompt(false);
      const headerId = res.headers.get("X-Chat-Session-Id");
      if (headerId && headerId !== sessionIdRef.current) {
        sessionIdRef.current = headerId;
        onSessionCreated(headerId);
      }
    },
    onError: () => {
      setSendingPrompt(false);
    },
    onFinish: async () => {
      setSendingPrompt(false);
      const skipCartRefresh = cartSyncedInTurnRef.current;
      cartSyncedInTurnRef.current = false;
      await onTurnFinished({ skipCartRefresh });
    },
  });

  const isBusy = isLoading || sendingPrompt;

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
  }, [messages, isBusy]);

  const pendingConfirm = useMemo(
    () => getPendingConfirmation(messages),
    [messages],
  );

  const starterCards = [
    {
      eyebrow: "Fast & Spicy",
      prompt: "Order something spicy under ₹300 in 30 mins",
    },
    {
      eyebrow: "Safe Dinner",
      prompt: `Show me safe dinner options in ${user.city}`,
    },
    {
      eyebrow: "Ask-vs-Act Flow",
      prompt: "I'm hungry, order me dinner",
    },
    {
      eyebrow: "Track",
      prompt: "Track my latest order",
    },
  ];

  async function onFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || isBusy) return;
    cartSyncedInTurnRef.current = false;
    setSendingPrompt(true);
    handleSubmit(e, {
      body: sessionIdRef.current ? { sessionId: sessionIdRef.current } : undefined,
    });
  }

  async function handleConfirmOrder(pending: PendingConfirmation) {
    if (isBusy) return;
    cartSyncedInTurnRef.current = false;
    setSendingPrompt(true);
    try {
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
    } finally {
      setSendingPrompt(false);
    }
  }

  const firstName = user.name.split(" ")[0];

  return (
    <section className="warm-card flex h-full min-h-[540px] min-w-0 flex-col overflow-hidden rounded-3xl lg:min-h-0">
      {/* Slim Editorial Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#EAE3D9] px-5 py-3">
        <div className="flex items-center gap-2">
          <BrandEmblem size="sm" />
          <h1 className="font-display text-[15px] font-semibold text-[#1C1917]">
            Genie
          </h1>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BBF7D0] bg-[#ECFDF3] px-2.5 py-0.5 text-[11px] font-medium text-[#15803D]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#15803D]" />
          MCP Guardrails Active
        </span>
      </div>

      {/* Scrollable Transcript */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
        {messages.length === 0 && !isBusy ? (
          <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center py-8 text-center">
            <BrandEmblem />
            <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-[#1C1917] sm:text-3xl">
              What are we craving today, {firstName}?
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[#6B625B]">
              Every search, allergen check, and checkout runs through our
              authenticated MCP server—and I always confirm before placing an
              order.
            </p>
            <div className="mt-6 grid w-full grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
              {starterCards.map(({ eyebrow, prompt }) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    if (isBusy) return;
                    cartSyncedInTurnRef.current = false;
                    setSendingPrompt(true);
                    void append(
                      { role: "user", content: prompt },
                      {
                        body: sessionIdRef.current
                          ? { sessionId: sessionIdRef.current }
                          : undefined,
                      },
                    ).finally(() => setSendingPrompt(false));
                  }}
                  className="group rounded-2xl border border-[#EAE3D9] bg-[#FAF7F2]/80 p-3.5 text-left transition hover:border-[#FED7AA] hover:bg-[#FFF3EB]/60 hover:shadow-[0_4px_16px_-8px_rgba(234,88,12,0.28)] active:scale-[0.98] disabled:opacity-60"
                >
                  <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#EA580C]">
                    {eyebrow}
                  </div>
                  <div className="mt-1 text-[13px] font-medium leading-snug text-[#1C1917] group-hover:text-[#9A3412]">
                    {prompt}
                  </div>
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

            if (isUser) {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[78%] rounded-2xl rounded-br-md bg-[#1C1917] px-4 py-2.5 text-sm text-[#FAF7F2] shadow-[0_2px_10px_rgba(28,25,23,0.12)]">
                    {parts.map((part, idx) =>
                      part.type === "text" && part.text.trim() ? (
                        <MessageText
                          key={idx}
                          text={part.text}
                          variant="user"
                        />
                      ) : null,
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex items-start gap-2.5">
                <div className="mt-0.5 shrink-0">
                  <BrandEmblem size="sm" />
                </div>
                <div className="min-w-0 max-w-[90%] flex-1 space-y-2.5">
                  {parts.map((part, idx) => {
                    if (part.type === "tool-invocation") {
                      return (
                        <div
                          key={part.toolInvocation.toolCallId || idx}
                          className="border-l-2 border-[#EAE3D9] pl-2.5"
                        >
                          <ToolTraceCard invocation={part.toolInvocation} />
                        </div>
                      );
                    }
                    if (part.type === "text" && part.text.trim()) {
                      return (
                        <div
                          key={idx}
                          className="text-[14.5px] leading-relaxed text-[#1C1917]"
                        >
                          <MessageText text={part.text} variant="assistant" />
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

        {isBusy ? (
          <div className="flex items-center gap-2.5 text-xs text-[#6B625B]">
            <BrandEmblem size="sm" />
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#EA580C]" />
              Genie is thinking...
            </span>
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      {/* Sticky Confirmation Bar */}
      {pendingConfirm && !isBusy ? (
        <div
          className={`mx-4 mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-[0_4px_16px_-8px_rgba(28,25,23,0.1)] ${
            pendingConfirm.isHighValueSecondStep
              ? "border-[#FDE68A] bg-[#FFFBEB]"
              : "border-[#BBF7D0] bg-[#ECFDF3]/85"
          }`}
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#1C1917]">
              {pendingConfirm.isHighValueSecondStep ? (
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" />
              )}
              <span className="font-mono">
                ₹{pendingConfirm.grandTotal} · ETA {pendingConfirm.etaMinutes}{" "}
                mins
              </span>
            </div>
            <p className="truncate text-[11px] text-[#6B625B]">
              Deliver to: {pendingConfirm.deliveryAddress}
            </p>
            {pendingConfirm.warning ? (
              <p className="text-[11px] font-medium text-[#D97706]">
                {pendingConfirm.warning}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => handleConfirmOrder(pendingConfirm)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-60 ${
              pendingConfirm.isHighValueSecondStep
                ? "bg-[#D97706] hover:bg-[#B45309]"
                : "bg-[#EA580C] hover:bg-[#C2410C]"
            }`}
          >
            {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {pendingConfirm.isHighValueSecondStep
              ? `Yes, Confirm High-Value (₹${pendingConfirm.grandTotal})`
              : "Yes, Confirm Order"}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="mx-4 mb-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
          {error.message || "Something went wrong while chatting with Genie."}
        </p>
      ) : null}

      {/* Floating Pill Composer */}
      <div className="shrink-0 px-3 pb-3 pt-1 sm:px-4 sm:pb-4">
        <form
          onSubmit={onFormSubmit}
          className="flex items-center gap-2 rounded-2xl border border-[#E5DDD2] bg-white p-1.5 pl-4 shadow-[0_2px_12px_-4px_rgba(28,25,23,0.08)] transition focus-within:border-[#EA580C] focus-within:ring-2 focus-within:ring-[#EA580C]/20"
        >
          <input
            value={input}
            onChange={handleInputChange}
            placeholder="Ask Genie for dishes, swap items, or track an order..."
            className="min-w-0 flex-1 bg-transparent py-2 text-sm text-[#1C1917] placeholder:text-[#9C9289] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isBusy || !input.trim()}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EA580C] text-white shadow-[0_2px_8px_rgba(234,88,12,0.28)] transition hover:bg-[#C2410C] active:scale-[0.94] disabled:bg-[#EAE3D9] disabled:text-[#9C9289] disabled:shadow-none"
            aria-label="Send message"
          >
            {isBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" strokeWidth={2.25} />
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
