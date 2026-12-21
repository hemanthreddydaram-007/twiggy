import { NextRequest } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { addToCart, removeCartItem } from "@/server/services/cart.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const user = await requireAuth(req);
    const { dishId } = await context.params;
    const body = (await req.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid JSON body.");
    })) as { quantity?: number };

    const cart = await addToCart(
      user,
      { dish_id: dishId, quantity: body.quantity, mode: "set" },
      "rest",
    );
    return Response.json(cart, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ dishId: string }> },
) {
  try {
    const user = await requireAuth(req);
    const { dishId } = await context.params;
    const cart = await removeCartItem(user, dishId);
    return Response.json(cart, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
