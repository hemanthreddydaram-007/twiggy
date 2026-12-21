import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { rotateBearerToken } from "@/server/services/auth.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = (await req.json().catch(() => ({}))) as { label?: unknown };
    const label = typeof body?.label === "string" ? body.label : "default";
    const result = await rotateBearerToken(user.id, label);
    return Response.json(result, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
