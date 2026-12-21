import { NextRequest } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { updateProfile } from "@/server/services/auth.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    return Response.json({ user }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = await req.json().catch(() => {
      throw new AppError("VALIDATION_ERROR", 400, "Invalid JSON body.");
    });
    const updated = await updateProfile(user.id, body);
    return Response.json({ user: updated }, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
