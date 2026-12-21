import { db } from "@/db";
import { toolAuditLogs } from "@/db/schema";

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
