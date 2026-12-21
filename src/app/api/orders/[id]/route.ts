import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { trackOrder } from "@/server/services/order.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    const order = await trackOrder(user, id, "rest");
    return Response.json(order, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
