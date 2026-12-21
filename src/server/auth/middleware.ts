import { and, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/db";
import { apiTokens, users } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { hashToken } from "./crypto";
import { AUTH_USER_SELECT, getSessionUser, type AuthUser } from "./session";

export type { AuthUser };

export async function requireBearerAuth(
  req: Request | NextRequest,
): Promise<AuthUser> {
  const header = req.headers.get("authorization");
  const match = header?.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) {
    throw new AppError(
      "UNAUTHORIZED",
      401,
      "Missing or invalid Bearer token.",
    );
  }

  const tokenHash = hashToken(token);
  const [row] = await db
    .select({ user: AUTH_USER_SELECT })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(and(eq(apiTokens.tokenHash, tokenHash), isNull(apiTokens.revokedAt)))
    .limit(1);

  if (!row) {
    throw new AppError(
      "UNAUTHORIZED",
      401,
      "Invalid or revoked Bearer token.",
    );
  }

  return row.user;
}

export async function requireSessionAuth(req: NextRequest): Promise<AuthUser> {
  const user = await getSessionUser(req);
  if (!user) {
    throw new AppError("UNAUTHORIZED", 401, "Authentication required.");
  }
  return user;
}

export async function requireAuth(req: NextRequest): Promise<AuthUser> {
  const header = req.headers.get("authorization");
  if (header && /^Bearer\b/i.test(header.trim())) {
    return requireBearerAuth(req);
  }
  return requireSessionAuth(req);
}
