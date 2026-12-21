import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import {
  deleteSession,
  getSessionWithMessages,
} from "@/server/services/chat.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    const data = await getSessionWithMessages(user.id, id);
    return Response.json(data, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    const deleted = await deleteSession(user.id, id);
    return Response.json({ ok: true, id: deleted.id }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
