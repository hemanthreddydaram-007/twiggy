import { NextRequest } from "next/server";
import { AppError, toErrorResponse } from "@/lib/errors";
import { requireAuth } from "@/server/auth/middleware";
import { getMenu } from "@/server/services/catalog.service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function parseOptionalNumber(
  sp: URLSearchParams,
  key: string,
): number | undefined {
  const raw = sp.get(key);
  if (raw === null || raw.trim() === "") {
    return undefined;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new AppError("VALIDATION_ERROR", 400, `Invalid numeric parameter "${key}".`);
  }
  return num;
}

function parseOptionalBool(sp: URLSearchParams, key: string): boolean | undefined {
  const raw = sp.get(key);
  if (raw === null || raw.trim() === "") {
    return undefined;
  }
  return raw === "true" || raw === "1";
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth(req);
    const { id } = await context.params;
    const sp = req.nextUrl.searchParams;
    const extraAllergens = sp
      .getAll("extra_excluded_allergens")
      .flatMap((v) => v.split(","))
      .map((v) => v.trim())
      .filter(Boolean);

    const result = await getMenu(
      user,
      id,
      {
        only_safe: parseOptionalBool(sp, "only_safe"),
        query: sp.get("query") ?? undefined,
        veg_only: parseOptionalBool(sp, "veg_only"),
        jain_only: parseOptionalBool(sp, "jain_only"),
        max_price: parseOptionalNumber(sp, "max_price"),
        min_spice: parseOptionalNumber(sp, "min_spice"),
        max_spice: parseOptionalNumber(sp, "max_spice"),
        max_eta_minutes: parseOptionalNumber(sp, "max_eta_minutes"),
        stricter_diet: sp.get("stricter_diet") ?? undefined,
        extra_excluded_allergens:
          extraAllergens.length > 0 ? extraAllergens : undefined,
      },
      "rest",
    );

    return Response.json(result, { status: 200 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
