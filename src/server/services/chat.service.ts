import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { chatMessages, chatSessions } from "@/db/schema";
import { AppError } from "@/lib/errors";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertValidSessionId(sessionId: string): void {
  if (!UUID_REGEX.test(sessionId)) {
    throw new AppError("NOT_FOUND", 404, "Chat session not found.");
  }
}

export async function listSessions(userId: string) {
  return db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId))
    .orderBy(desc(chatSessions.updatedAt));
}

export async function createSession(userId: string, title?: string) {
  const cleanTitle = title?.trim() || "New Order Chat";
  const [created] = await db
    .insert(chatSessions)
    .values({
      userId,
      title: cleanTitle.slice(0, 80),
    })
    .returning();
  return created;
}

export async function getSessionWithMessages(
  userId: string,
  sessionId: string,
) {
  assertValidSessionId(sessionId);

  const [session] = await db
    .select()
    .from(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
    .limit(1);

  if (!session) {
    throw new AppError("NOT_FOUND", 404, "Chat session not found.");
  }

  const messages = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, session.id))
    .orderBy(asc(chatMessages.createdAt));

  return { session, messages };
}

export async function deleteSession(userId: string, sessionId: string) {
  assertValidSessionId(sessionId);

  const [deleted] = await db
    .delete(chatSessions)
    .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
    .returning({ id: chatSessions.id });

  if (!deleted) {
    throw new AppError("NOT_FOUND", 404, "Chat session not found.");
  }

  return deleted;
}

export async function appendMessage(
  sessionId: string,
  input: {
    role: "user" | "assistant" | "system";
    content: string;
    partsJson?: unknown;
  },
) {
  assertValidSessionId(sessionId);
  const now = new Date();

  const [created] = await db
    .insert(chatMessages)
    .values({
      sessionId,
      role: input.role,
      content: input.content,
      partsJson: input.partsJson ?? null,
      createdAt: now,
    })
    .returning();

  await db
    .update(chatSessions)
    .set({ updatedAt: now })
    .where(eq(chatSessions.id, sessionId));

  return created;
}

export async function updateSessionTitleIfDefault(
  sessionId: string,
  title: string,
) {
  const clean = title.trim().slice(0, 60);
  if (!clean) {
    return;
  }
  await db
    .update(chatSessions)
    .set({ title: clean, updatedAt: new Date() })
    .where(
      and(
        eq(chatSessions.id, sessionId),
        eq(chatSessions.title, "New Order Chat"),
      ),
    );
}
