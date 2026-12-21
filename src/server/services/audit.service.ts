import { db } from "@/db";
import { toolAuditLogs } from "@/db/schema";

const GUARDRAIL_ERROR_CODES = new Set([
  "DIET_VIOLATION",
  "ALLERGEN_VIOLATION",
  "RESTAURANT_CLOSED",
  "HIGH_VALUE_RECONFIRM_REQUIRED",
  "HIGH_VALUE_SAME_TURN_BLOCKED",
  "CONFIRMATION_INVALID",
  "CONFIRMATION_EXPIRED",
  "CONFIRMATION_ALREADY_USED",
  "CONFIRMATION_CART_MISMATCH",
  "CONFIRMATION_SAME_TURN_BLOCKED",
  "CART_RESTAURANT_CONFLICT",
  "ORDER_NOT_CANCELLABLE",
  "USER_CONFIRMATION_MISSING",
]);

export function statusForErrorCode(
  errorCode?: string | null,
): "blocked" | "error" {
  return errorCode && GUARDRAIL_ERROR_CODES.has(errorCode)
    ? "blocked"
    : "error";
}

export interface AuditLogInput {
  userId: string;
  source: string;
  toolName: string;
  status: "ok" | "blocked" | "error";
  errorCode?: string | null;
  injectionDetected?: boolean;
  latencyMs: number;
}

export async function logToolAudit(input: AuditLogInput): Promise<void> {
  try {
    await db.insert(toolAuditLogs).values({
      userId: input.userId,
      source: input.source,
      toolName: input.toolName,
      status: input.status,
      errorCode: input.errorCode ?? null,
      injectionDetected: input.injectionDetected ?? false,
      latencyMs: Math.max(0, Math.round(input.latencyMs)),
    });
  } catch (err) {
    console.error("Failed to write tool audit log:", err);
  }
}
