import { NextRequest, NextResponse } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { createSession, setSessionCookie } from "@/server/auth/session";
import { signup } from "@/server/services/auth.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid JSON body.");
    });
    const { user, mcp_token } = await signup(body);
    const { signedValue } = await createSession(user.id);
    const res = NextResponse.json({ user, mcp_token }, { status: 201 });
    setSessionCookie(res, signedValue);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
