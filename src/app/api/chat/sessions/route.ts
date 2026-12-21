import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { createSession, listSessions } from "@/server/services/chat.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const sessions = await listSessions(user.id);
    return Response.json({ sessions }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = (await req.json().catch(() => ({}))) as { title?: unknown };
    const title = typeof body?.title === "string" ? body.title : undefined;
    const session = await createSession(user.id, title);
    return Response.json({ session }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
