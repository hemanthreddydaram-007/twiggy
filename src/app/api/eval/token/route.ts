import { NextRequest } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { createEvalUserAndToken } from "@/server/services/auth.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const result = await createEvalUserAndToken(body);
    return Response.json(result, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
