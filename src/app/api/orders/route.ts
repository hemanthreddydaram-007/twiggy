import { NextRequest } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { listOrders, placeOrder } from "@/server/services/order.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const orders = await listOrders(user);
    return Response.json({ orders }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = (await req.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid JSON body.");
    })) as {
      confirmation_id?: string;
      reconfirm_code?: string;
      turnId?: string;
      extra_excluded_allergens?: string[];
      stricter_diet?: string;
    };

    const order = await placeOrder(user, {
      confirmation_id: body.confirmation_id,
      reconfirm_code: body.reconfirm_code,
      turnId: body.turnId,
      extra_excluded_allergens: body.extra_excluded_allergens,
      stricter_diet: body.stricter_diet,
      source: "rest",
    });

    return Response.json(order, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
