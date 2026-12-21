"use client";

import { ChevronDown, ChevronRight, Wrench } from "lucide-react";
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
    ? "bg-amber-50 text-amber-700 border-amber-200"
    : isBlocked
      ? "bg-red-50 text-red-700 border-red-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/80 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-slate-100/80"
      >
        <div className="flex min-w-0 items-center gap-2">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          )}
          <Wrench className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span className="truncate font-mono font-medium text-slate-800">
            {invocation.toolName}
          </span>
          {isBlocked && typeof resultObj?.error_code === "string" ? (
            <span className="truncate font-mono text-[11px] text-red-600">
              {resultObj.error_code}
            </span>
          ) : null}
        </div>
        <span
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${statusClasses}`}
        >
          {statusLabel}
        </span>
      </button>

      {open ? (
        <div className="space-y-2 border-t border-slate-200 bg-white px-3 py-2.5">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Arguments
            </div>
            <pre className="max-h-40 overflow-auto rounded-md bg-slate-950 p-2 font-mono text-[11px] text-slate-100">
              {JSON.stringify(invocation.args ?? {}, null, 2)}
            </pre>
          </div>
          {!isRunning ? (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Result
              </div>
              <pre className="max-h-56 overflow-auto rounded-md bg-slate-950 p-2 font-mono text-[11px] text-slate-100">
                {JSON.stringify(invocation.result ?? null, null, 2)}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
