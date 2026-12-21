import type { Message } from "ai";
import { NextRequest } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { streamGenieTurn } from "@/server/agent/runner";
import { requireAuth } from "@/server/auth/middleware";
import {
  createSession,
  getSessionWithMessages,
} from "@/server/services/chat.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = (await req.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid JSON body.");
    })) as {
      messages?: unknown;
      sessionId?: unknown;
      confirmedConfirmationId?: unknown;
    };

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        400,
        "messages must be a non-empty array.",
      );
    }

    let sessionId: string;
    if (typeof body.sessionId === "string" && body.sessionId.trim()) {
      const existing = await getSessionWithMessages(
        user.id,
        body.sessionId.trim(),
      );
      sessionId = existing.session.id;
    } else {
      const created = await createSession(user.id);
      sessionId = created.id;
    }

    const confirmedConfirmationId =
      typeof body.confirmedConfirmationId === "string" &&
      body.confirmedConfirmationId.trim()
        ? body.confirmedConfirmationId.trim()
        : undefined;

    return await streamGenieTurn({
      user,
      sessionId,
      messages: body.messages as Message[],
      confirmedConfirmationId,
      signal: req.signal,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
