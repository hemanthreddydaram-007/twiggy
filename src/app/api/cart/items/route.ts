import { NextRequest } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { addToCart, type AddToCartInput } from "@/server/services/cart.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = (await req.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid JSON body.");
    })) as AddToCartInput;

    const cart = await addToCart(user, body, "rest");
    return Response.json(cart, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
