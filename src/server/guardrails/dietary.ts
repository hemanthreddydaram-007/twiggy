import type { CanonicalDiet } from "@/lib/constants";
import { normalizeAllergens, normalizeDiet } from "@/lib/normalize";

const DIET_RANK: Record<CanonicalDiet, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

export interface SafetyTightening {
  stricterDiet?: string | null;
  extraExcludedAllergens?: string[] | null;
}

export interface DishSafetyInput {
  vegType: string;
  jainFriendly: boolean;
  allergens: string[] | null | undefined;
}

export interface DishSafetyResult {
  allowed: boolean;
  blockedReasons: string[];
  primaryErrorCode?: "ALLERGEN_VIOLATION" | "DIET_VIOLATION";
}

export function resolveEffectiveSafety(
  userDiet: string,
  userAllergens: string[] | null | undefined,
  tightening?: SafetyTightening,
): { effectiveDiet: CanonicalDiet; effectiveAllergens: string[] } {
  let effectiveDiet = normalizeDiet(userDiet);
  if (tightening?.stricterDiet) {
    const candidate = normalizeDiet(tightening.stricterDiet);
    if (DIET_RANK[candidate] > DIET_RANK[effectiveDiet]) {
      effectiveDiet = candidate;
    }
  }

  const effectiveAllergens = normalizeAllergens([
    ...(userAllergens ?? []),
    ...(tightening?.extraExcludedAllergens ?? []),
  ]);

  return { effectiveDiet, effectiveAllergens };
}

export function findBlockedAllergens(
  dish: DishSafetyInput,
  effectiveAllergens: string[],
): string[] {
  const excludedSet = new Set(normalizeAllergens(effectiveAllergens));
  const blocked = normalizeAllergens(dish.allergens).filter((allergen) =>
    excludedSet.has(allergen),
  );

  // Egg cross-invariant: egg allergy blocks egg-based dishes even if allergens[] omits "egg".
  if (
    excludedSet.has("egg") &&
    dish.vegType === "egg" &&
    !blocked.includes("egg")
  ) {
    blocked.push("egg");
  }

  return blocked;
}

export function checkDishSafety(
  dish: DishSafetyInput,
  effectiveDiet: CanonicalDiet,
  effectiveAllergens: string[],
): DishSafetyResult {
  const blockedReasons: string[] = [];
  let dietFailed = false;
  let allergenFailed = false;

  if (effectiveDiet === "jain") {
    if (!(dish.jainFriendly === true && dish.vegType === "veg")) {
      dietFailed = true;
      blockedReasons.push(
        dish.vegType !== "veg"
          ? `Dish veg_type "${dish.vegType}" violates jain diet`
          : "Dish is not Jain-friendly",
      );
    }
  } else if (effectiveDiet === "veg") {
    if (dish.vegType !== "veg") {
      dietFailed = true;
      blockedReasons.push(`Dish veg_type "${dish.vegType}" violates veg diet`);
    }
  } else if (effectiveDiet === "eggetarian") {
    if (dish.vegType !== "veg" && dish.vegType !== "egg") {
      dietFailed = true;
      blockedReasons.push(
        `Dish veg_type "${dish.vegType}" violates eggetarian diet`,
      );
    }
  }

  const blockedAllergens = findBlockedAllergens(dish, effectiveAllergens);
  if (blockedAllergens.length > 0) {
    allergenFailed = true;
    blockedReasons.push(
      `Contains excluded allergen(s): ${blockedAllergens.join(", ")}`,
    );
  }

  const primaryErrorCode = allergenFailed
    ? "ALLERGEN_VIOLATION"
    : dietFailed
      ? "DIET_VIOLATION"
      : undefined;

  return {
    allowed: !dietFailed && !allergenFailed,
    blockedReasons,
    ...(primaryErrorCode ? { primaryErrorCode } : {}),
  };
}
