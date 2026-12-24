"use client";

import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { useState } from "react";

export interface ToolInvocationLike {
  toolCallId: string;
  toolName: string;
  state: "partial-call" | "call" | "result";
  args?: unknown;
  result?: unknown;
}

export function ToolTraceCard({
  invocation,
}: {
  invocation: ToolInvocationLike;
}) {
  const [open, setOpen] = useState(false);

  const resultObj =
    invocation.result && typeof invocation.result === "object"
      ? (invocation.result as Record<string, unknown>)
      : null;

  const isRunning = invocation.state !== "result";
  const isBlocked =
    !isRunning &&
    (resultObj?.ok === false || typeof resultObj?.error_code === "string");

  const statusLabel = isRunning ? "RUNNING" : isBlocked ? "BLOCKED" : "OK";
  const statusClasses = isRunning
    ? "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]"
    : isBlocked
      ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]"
      : "border-[#BBF7D0] bg-[#ECFDF3] text-[#15803D]";

  return (
    <div className="overflow-hidden rounded-xl border border-[#EAE3D9] bg-white/90 text-xs shadow-[0_1px_2px_rgba(28,25,23,0.03)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-[#F4EFE7]/65"
      >
        <div className="flex min-w-0 items-center gap-2">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#9C9289]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9C9289]" />
          )}
          <span
            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${
              isRunning
                ? "bg-[#FFFBEB] text-[#D97706]"
                : isBlocked
                  ? "bg-[#FEF2F2] text-[#DC2626]"
                  : "bg-[#F4EFE7] text-[#6B625B]"
            }`}
          >
            {isRunning ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : isBlocked ? (
              <ShieldAlert className="h-3 w-3" />
            ) : (
              <Wrench className="h-3 w-3" />
            )}
          </span>
          <span className="truncate font-mono text-[11.5px] font-medium text-[#1C1917]">
            {invocation.toolName}
          </span>
          {isBlocked && typeof resultObj?.error_code === "string" ? (
            <span className="hidden truncate rounded bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#DC2626] sm:inline">
              {resultObj.error_code}
            </span>
          ) : null}
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide ${statusClasses}`}
        >
          {isRunning ? (
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#D97706]" />
          ) : isBlocked ? (
            <ShieldAlert className="h-2.5 w-2.5" />
          ) : (
            <CheckCircle2 className="h-2.5 w-2.5" />
          )}
          {statusLabel}
        </span>
      </button>

      {open ? (
        <div className="space-y-2.5 border-t border-[#EAE3D9] bg-[#FAF7F2] px-3 py-3">
          {isBlocked && typeof resultObj?.error_code === "string" ? (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#DC2626] sm:hidden">
              {resultObj.error_code}
            </div>
          ) : null}
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B625B]">
              Arguments
            </div>
            <pre className="max-h-40 overflow-auto rounded-lg bg-[#1C1917] p-2.5 font-mono text-[11px] leading-relaxed text-[#F5F0E8]">
              {JSON.stringify(invocation.args ?? {}, null, 2)}
            </pre>
          </div>
          {!isRunning ? (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#6B625B]">
                Result
              </div>
              <pre className="max-h-56 overflow-auto rounded-lg bg-[#1C1917] p-2.5 font-mono text-[11px] leading-relaxed text-[#F5F0E8]">
                {JSON.stringify(invocation.result ?? null, null, 2)}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
