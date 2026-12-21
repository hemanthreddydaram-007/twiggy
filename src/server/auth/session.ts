import crypto from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { users, userSessions } from "@/db/schema";
import { generateSessionToken, hashToken } from "./crypto";

export const SESSION_COOKIE_NAME = "twiggy_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export const AUTH_USER_SELECT = {
  id: users.id,
  email: users.email,
  name: users.name,
  city: users.city,
  address: users.address,
  lat: users.lat,
  lng: users.lng,
  diet: users.diet,
  allergens: users.allergens,
  defaultBudget: users.defaultBudget,
  isEvalUser: users.isEvalUser,
  createdAt: users.createdAt,
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  defaultBudget: number;
  isEvalUser: boolean;
  createdAt: Date;
}

const globalForSession = globalThis as typeof globalThis & {
  __twiggyDevSessionSecret?: string;
};

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET;
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is not configured in production.");
  }
  if (!globalForSession.__twiggyDevSessionSecret) {
    globalForSession.__twiggyDevSessionSecret = crypto
      .randomBytes(32)
      .toString("hex");
  }
  return globalForSession.__twiggyDevSessionSecret;
}

function signSessionValue(plaintext: string): string {
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(plaintext)
    .digest("hex");
  return `${plaintext}.${sig}`;
}

function verifySignedSessionValue(signedValue: string): string | null {
  const parts = signedValue.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [plaintext, sigHex] = parts;
  if (!plaintext || !sigHex || sigHex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(sigHex)) {
    return null;
  }

  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(plaintext)
    .digest();
  const provided = Buffer.from(sigHex, "hex");
  if (expected.length !== provided.length) {
    return null;
  }

  return crypto.timingSafeEqual(expected, provided) ? plaintext : null;
}

export async function createSession(
  userId: string,
): Promise<{ signedValue: string; expiresAt: Date }> {
  const { plaintext, hash } = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  await db.insert(userSessions).values({
    userId,
    tokenHash: hash,
    expiresAt,
  });

  return { signedValue: signSessionValue(plaintext), expiresAt };
}

export function setSessionCookie(res: NextResponse, signedValue: string): void {
  res.cookies.set(SESSION_COOKIE_NAME, signedValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionUser(
  req: NextRequest,
): Promise<AuthUser | null> {
  const signedValue = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!signedValue) {
    return null;
  }

  const plaintext = verifySignedSessionValue(signedValue);
  if (!plaintext) {
    return null;
  }

  const tokenHash = hashToken(plaintext);
  const [row] = await db
    .select({ user: AUTH_USER_SELECT })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        gt(userSessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  return row?.user ?? null;
}

export async function revokeSession(req: NextRequest): Promise<void> {
  const signedValue = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!signedValue) {
    return;
  }

  const plaintext = verifySignedSessionValue(signedValue);
  if (!plaintext) {
    return;
  }

  await db
    .delete(userSessions)
    .where(eq(userSessions.tokenHash, hashToken(plaintext)));
}
