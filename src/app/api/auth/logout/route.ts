import { NextRequest, NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { clearSessionCookie, revokeSession } from "@/server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    await revokeSession(req);
    const res = NextResponse.json({ ok: true }, { status: 200 });
    clearSessionCookie(res);
    return res;
  } catch (err) {
    return toErrorResponse(err);
  }
}
