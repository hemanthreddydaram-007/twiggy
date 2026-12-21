import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { clearCart, viewCart } from "@/server/services/cart.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const cart = await viewCart(user);
    return Response.json(cart, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const cart = await clearCart(user);
    return Response.json(cart, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
