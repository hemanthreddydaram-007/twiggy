import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { previewOrder } from "@/server/services/order.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = (await req.json().catch(() => ({}))) as {
      turnId?: string;
      extra_excluded_allergens?: string[];
      stricter_diet?: string;
    };

    const preview = await previewOrder(user, {
      turnId: body.turnId,
      extra_excluded_allergens: body.extra_excluded_allergens,
      stricter_diet: body.stricter_diet,
      source: "rest",
    });

    return Response.json(preview, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
