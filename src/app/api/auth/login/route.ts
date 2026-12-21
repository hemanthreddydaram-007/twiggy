import { NextRequest, NextResponse } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { createSession, setSessionCookie } from "@/server/auth/session";
import { login } from "@/server/services/auth.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid JSON body.");
    });
    const user = await login(body);
    const { signedValue } = await createSession(user.id);
    const res = NextResponse.json({ user }, { status: 200 });
    setSessionCookie(res, signedValue);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
