import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { cancelOrder } from "@/server/services/order.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    const body = (await req.json().catch(() => ({}))) as { reason?: unknown };
    const reason = typeof body?.reason === "string" ? body.reason : undefined;
    const order = await cancelOrder(user, id, reason, "rest");
    return Response.json(order, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
