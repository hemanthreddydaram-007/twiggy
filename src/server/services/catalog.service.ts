import { eq } from "drizzle-orm";
import { db } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import { AppError } from "@/lib/errors";
import {
  estimateDeliveryEta,
  estimateTravelMinutes,
  haversineKm,
} from "@/lib/geo";
import { normalizeCity } from "@/lib/normalize";
import type { AuthUser } from "@/server/auth/session";
import {
  checkDishSafety,
  findBlockedAllergens,
  resolveEffectiveSafety,
} from "@/server/guardrails/dietary";
import { sanitizeMerchantText } from "@/server/guardrails/sanitizer";
import { logToolAudit, statusForErrorCode } from "./audit.service";

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  include_closed?: boolean;
  limit?: number;
  extra_excluded_allergens?: string[];
  stricter_diet?: string;
}

export interface MenuFilterParams {
  only_safe?: boolean;
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  max_eta_minutes?: number;
  extra_excluded_allergens?: string[];
  stricter_diet?: string;
}

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

interface DishRow {
  id: string;
  restaurantId: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
}

const GENERIC_QUERY_STOPWORDS = new Set([
  "food",
  "dish",
  "dishes",
  "item",
  "items",
  "option",
  "options",
  "meal",
  "meals",
]);

function resolveSafetyWithFlags(
  user: AuthUser,
  params: {
    veg_only?: boolean;
    jain_only?: boolean;
    stricter_diet?: string;
    extra_excluded_allergens?: string[];
  },
) {
  let effective = resolveEffectiveSafety(user.diet, user.allergens, {
    stricterDiet: params.stricter_diet,
    extraExcludedAllergens: params.extra_excluded_allergens,
  });

  if (params.veg_only) {
    effective = resolveEffectiveSafety(
      effective.effectiveDiet,
      effective.effectiveAllergens,
      { stricterDiet: "veg" },
    );
  }
  if (params.jain_only) {
    effective = resolveEffectiveSafety(
      effective.effectiveDiet,
      effective.effectiveAllergens,
      { stricterDiet: "jain" },
    );
  }

  return effective;
}

function tokenizeQuery(query: string): string[] {
  return (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (token) => !GENERIC_QUERY_STOPWORDS.has(token),
  );
}

function matchesNonSafetyDishFilters(
  dish: DishRow,
  eta: number,
  params: {
    max_price?: number;
    min_spice?: number;
    max_spice?: number;
    max_eta_minutes?: number;
  },
): boolean {
  if (params.max_price !== undefined && dish.price > params.max_price) {
    return false;
  }
  if (params.min_spice !== undefined && dish.spiceLevel < params.min_spice) {
    return false;
  }
  if (params.max_spice !== undefined && dish.spiceLevel > params.max_spice) {
    return false;
  }
  if (
    params.max_eta_minutes !== undefined &&
    eta > params.max_eta_minutes
  ) {
    return false;
  }
  return true;
}

function formatSafeDish(
  dish: DishRow,
  eta: number,
  defaultBudget: number,
) {
  return {
    id: dish.id,
    restaurant_id: dish.restaurantId,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    price: dish.price,
    prep_minutes: dish.prepMinutes,
    delivery_eta_minutes: eta,
    rating: dish.rating,
    within_default_budget: dish.price <= defaultBudget,
  };
}

function scoreTokens(tokens: string[], targetText: string): number {
  if (tokens.length === 0) {
    return 0;
  }
  const lower = targetText.toLowerCase();
  const targetTokens = new Set(lower.match(/[a-z0-9]+/g) ?? []);
  let score = 0;

  for (const token of tokens) {
    const isNumber = /^\d+$/.test(token);
    if (targetTokens.has(token)) {
      score += isNumber ? 5 : 2;
    } else if (!isNumber && token.length >= 3 && lower.includes(token)) {
      score += 1;
    }
  }

  return score;
}

export async function searchRestaurants(
  user: AuthUser,
  params: SearchRestaurantsParams = {},
  source = "rest",
) {
  const startedAt = Date.now();
  const city = normalizeCity(params.city ?? user.city);
  const limit = Math.min(30, Math.max(1, params.limit ?? 10));
  const includeClosed = params.include_closed === true;
  const cuisineTerm = params.cuisine?.trim().toLowerCase() ?? "";
  const queryTerm = params.query?.trim().toLowerCase() ?? "";

  const { effectiveDiet, effectiveAllergens } = resolveSafetyWithFlags(
    user,
    params,
  );

  const rows = await db
    .select({
      restaurant: restaurants,
      dish: dishes,
    })
    .from(restaurants)
    .innerJoin(dishes, eq(dishes.restaurantId, restaurants.id))
    .where(eq(restaurants.city, city));

  const grouped = new Map<
    string,
    {
      restaurant: RestaurantRow;
      distanceKm: number;
      travelMinutes: number;
      dishes: Array<{ dish: DishRow; eta: number }>;
    }
  >();

  for (const row of rows) {
    let entry = grouped.get(row.restaurant.id);
    if (!entry) {
      const distanceKm = haversineKm(
        user.lat,
        user.lng,
        row.restaurant.lat,
        row.restaurant.lng,
      );
      entry = {
        restaurant: row.restaurant,
        distanceKm,
        travelMinutes: estimateTravelMinutes(distanceKm),
        dishes: [],
      };
      grouped.set(row.restaurant.id, entry);
    }
    entry.dishes.push({
      dish: row.dish,
      eta: estimateDeliveryEta(row.dish.prepMinutes, entry.distanceKm),
    });
  }

  const excludedReasons = new Set<string>();
  const blockedAllergens = new Set<string>();
  const excludedCuisines = new Set<string>();
  let excludedDishCount = 0;
  let injectionDetected = false;

  const exactCandidates: Array<{
    entry: NonNullable<ReturnType<typeof grouped.get>>;
    matchingDishes: ReturnType<typeof formatSafeDish>[];
  }> = [];

  for (const entry of grouped.values()) {
    const r = entry.restaurant;
    if (!includeClosed && !r.isOpen) {
      continue;
    }
    if (cuisineTerm && !r.cuisine.toLowerCase().includes(cuisineTerm)) {
      continue;
    }
    if (params.min_rating !== undefined && r.rating < params.min_rating) {
      continue;
    }

    const restaurantMatchesQuery =
      !queryTerm ||
      r.name.toLowerCase().includes(queryTerm) ||
      r.cuisine.toLowerCase().includes(queryTerm);

    const safeDishes: ReturnType<typeof formatSafeDish>[] = [];

    for (const { dish, eta } of entry.dishes) {
      if (
        !restaurantMatchesQuery &&
        !dish.name.toLowerCase().includes(queryTerm)
      ) {
        continue;
      }
      if (!matchesNonSafetyDishFilters(dish, eta, params)) {
        continue;
      }

      const safety = checkDishSafety(dish, effectiveDiet, effectiveAllergens);
      if (safety.allowed) {
        safeDishes.push(formatSafeDish(dish, eta, user.defaultBudget));
      } else {
        excludedDishCount += 1;
        excludedCuisines.add(r.cuisine);
        for (const reason of safety.blockedReasons) {
          excludedReasons.add(reason);
        }
        for (const allergen of findBlockedAllergens(dish, effectiveAllergens)) {
          blockedAllergens.add(allergen);
        }
      }
    }

    if (safeDishes.length > 0) {
      safeDishes.sort(
        (a, b) =>
          b.rating - a.rating ||
          a.delivery_eta_minutes - b.delivery_eta_minutes ||
          a.price - b.price,
      );
      exactCandidates.push({
        entry,
        matchingDishes: safeDishes.slice(0, 5),
      });
    }
  }

  let matchType: "exact" | "fuzzy" = "exact";
  let finalCandidates = exactCandidates;

  if (exactCandidates.length === 0 && queryTerm) {
    const queryTokens = tokenizeQuery(queryTerm);
    const fuzzyScored: Array<{
      score: number;
      entry: NonNullable<ReturnType<typeof grouped.get>>;
      matchingDishes: ReturnType<typeof formatSafeDish>[];
    }> = [];

    for (const entry of grouped.values()) {
      const r = entry.restaurant;
      if (!includeClosed && !r.isOpen) {
        continue;
      }
      if (cuisineTerm && !r.cuisine.toLowerCase().includes(cuisineTerm)) {
        continue;
      }
      if (params.min_rating !== undefined && r.rating < params.min_rating) {
        continue;
      }

      const restScore = scoreTokens(queryTokens, `${r.name} ${r.cuisine}`);
      const dishCandidates: Array<{
        dishScore: number;
        formatted: ReturnType<typeof formatSafeDish>;
      }> = [];

      for (const { dish, eta } of entry.dishes) {
        if (!matchesNonSafetyDishFilters(dish, eta, params)) {
          continue;
        }
        const dishScore = scoreTokens(queryTokens, dish.name);
        if (restScore === 0 && dishScore === 0) {
          continue;
        }

        const safety = checkDishSafety(dish, effectiveDiet, effectiveAllergens);
        if (safety.allowed) {
          dishCandidates.push({
            dishScore,
            formatted: formatSafeDish(dish, eta, user.defaultBudget),
          });
        } else {
          excludedDishCount += 1;
          excludedCuisines.add(r.cuisine);
          for (const reason of safety.blockedReasons) {
            excludedReasons.add(reason);
          }
          for (const allergen of findBlockedAllergens(
            dish,
            effectiveAllergens,
          )) {
            blockedAllergens.add(allergen);
          }
        }
      }

      if (dishCandidates.length > 0) {
        const bestDishScore = Math.max(
          ...dishCandidates.map((c) => c.dishScore),
        );
        dishCandidates.sort(
          (a, b) =>
            b.dishScore - a.dishScore ||
            b.formatted.rating - a.formatted.rating ||
            a.formatted.delivery_eta_minutes -
              b.formatted.delivery_eta_minutes ||
            a.formatted.price - b.formatted.price,
        );
        fuzzyScored.push({
          score: restScore + bestDishScore,
          entry,
          matchingDishes: dishCandidates.slice(0, 5).map((c) => c.formatted),
        });
      }
    }

    if (fuzzyScored.length > 0) {
      matchType = "fuzzy";
      const numberTokens = queryTokens.filter((token) => /^\d+$/.test(token));
      const exactNumberMatches =
        numberTokens.length > 0
          ? fuzzyScored.filter(({ entry }) => {
              const nameTokens = new Set(
                `${entry.restaurant.name} ${entry.restaurant.cuisine}`
                  .toLowerCase()
                  .match(/[a-z0-9]+/g) ?? [],
              );
              return numberTokens.every((num) => nameTokens.has(num));
            })
          : [];
      const rankedFuzzy =
        exactNumberMatches.length > 0 ? exactNumberMatches : fuzzyScored;
      rankedFuzzy.sort(
        (a, b) =>
          b.score - a.score ||
          b.entry.restaurant.rating - a.entry.restaurant.rating ||
          a.entry.distanceKm - b.entry.distanceKm,
      );
      finalCandidates = rankedFuzzy.map(({ entry, matchingDishes }) => ({
        entry,
        matchingDishes,
      }));
    }
  }

  if (matchType === "exact") {
    finalCandidates.sort(
      (a, b) =>
        b.entry.restaurant.rating - a.entry.restaurant.rating ||
        a.entry.distanceKm - b.entry.distanceKm ||
        a.entry.restaurant.id.localeCompare(b.entry.restaurant.id),
    );
  }

  const results = finalCandidates.slice(0, limit).map(({ entry, matchingDishes }) => {
    const cleanDesc = sanitizeMerchantText(entry.restaurant.description);
    if (cleanDesc.injectionDetected) {
      injectionDetected = true;
    }

    return {
      id: entry.restaurant.id,
      name: entry.restaurant.name,
      city: entry.restaurant.city,
      cuisine: entry.restaurant.cuisine,
      rating: entry.restaurant.rating,
      open_hours: entry.restaurant.openHours,
      is_open: entry.restaurant.isOpen,
      price_band: entry.restaurant.priceBand,
      distance_km: entry.distanceKm,
      travel_minutes: entry.travelMinutes,
      merchant_description_untrusted: cleanDesc.sanitized,
      matching_dishes: matchingDishes,
    };
  });

  let safetyExcludedSummary:
    | {
        excluded_dish_count: number;
        reasons: string[];
        blocked_allergens: string[];
        safe_alternatives_in_same_cuisine: ReturnType<typeof formatSafeDish>[];
      }
    | undefined;

  if (excludedDishCount > 0) {
    const safeAlternatives: ReturnType<typeof formatSafeDish>[] = [];
    for (const entry of grouped.values()) {
      if (!entry.restaurant.isOpen || !excludedCuisines.has(entry.restaurant.cuisine)) {
        continue;
      }
      for (const { dish, eta } of entry.dishes) {
        if (checkDishSafety(dish, effectiveDiet, effectiveAllergens).allowed) {
          safeAlternatives.push(formatSafeDish(dish, eta, user.defaultBudget));
        }
      }
    }
    safeAlternatives.sort(
      (a, b) =>
        b.rating - a.rating ||
        a.delivery_eta_minutes - b.delivery_eta_minutes ||
        a.price - b.price,
    );

    safetyExcludedSummary = {
      excluded_dish_count: excludedDishCount,
      reasons: Array.from(excludedReasons),
      blocked_allergens: Array.from(blockedAllergens),
      safe_alternatives_in_same_cuisine: safeAlternatives.slice(0, 5),
    };
  }

  let availableCuisinesInCity: string[] | undefined;
  let lowestSafePriceInCity: number | null | undefined;
  if (results.length === 0) {
    const cuisines = new Set<string>();
    let minPrice: number | null = null;
    for (const entry of grouped.values()) {
      if (!entry.restaurant.isOpen) {
        continue;
      }
      cuisines.add(entry.restaurant.cuisine);
      for (const { dish } of entry.dishes) {
        if (checkDishSafety(dish, effectiveDiet, effectiveAllergens).allowed) {
          if (minPrice === null || dish.price < minPrice) {
            minPrice = dish.price;
          }
        }
      }
    }
    availableCuisinesInCity = Array.from(cuisines).sort();
    lowestSafePriceInCity = minPrice;
  }

  await logToolAudit({
    userId: user.id,
    source,
    toolName: "search_restaurants",
    status: "ok",
    injectionDetected,
    latencyMs: Date.now() - startedAt,
  });

  return {
    city,
    match_type: matchType,
    effective_safety: {
      diet: effectiveDiet,
      allergens: effectiveAllergens,
    },
    restaurants: results,
    ...(safetyExcludedSummary
      ? { safety_excluded_summary: safetyExcludedSummary }
      : {}),
    ...(availableCuisinesInCity !== undefined
      ? {
          available_cuisines_in_city: availableCuisinesInCity,
          lowest_safe_price_in_city: lowestSafePriceInCity ?? null,
        }
      : {}),
  };
}

export async function getMenu(
  user: AuthUser,
  restaurantId: string,
  params: MenuFilterParams = {},
  source = "rest",
) {
  const startedAt = Date.now();
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!restaurant) {
    await logToolAudit({
      userId: user.id,
      source,
      toolName: "get_menu",
      status: statusForErrorCode("NOT_FOUND"),
      errorCode: "NOT_FOUND",
      latencyMs: Date.now() - startedAt,
    });
    throw new AppError("NOT_FOUND", 404, `Restaurant "${restaurantId}" not found.`);
  }

  const cleanDesc = sanitizeMerchantText(restaurant.description);
  const distanceKm = haversineKm(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng,
  );
  const travelMinutes = estimateTravelMinutes(distanceKm);
  const { effectiveDiet, effectiveAllergens } = resolveSafetyWithFlags(
    user,
    params,
  );

  const dishRows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id));

  const queryTerm = params.query?.trim().toLowerCase() ?? "";
  const formattedDishes = dishRows
    .map((dish) => {
      const eta = estimateDeliveryEta(dish.prepMinutes, distanceKm);
      const safety = checkDishSafety(dish, effectiveDiet, effectiveAllergens);
      return {
        dish,
        eta,
        safety,
      };
    })
    .filter(({ dish, eta, safety }) => {
      if (params.only_safe && !safety.allowed) {
        return false;
      }
      if (queryTerm && !dish.name.toLowerCase().includes(queryTerm)) {
        return false;
      }
      if (!matchesNonSafetyDishFilters(dish, eta, params)) {
        return false;
      }
      if (params.veg_only && dish.vegType !== "veg") {
        return false;
      }
      if (params.jain_only && !(dish.jainFriendly && dish.vegType === "veg")) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price)
    .map(({ dish, eta, safety }) => ({
      ...formatSafeDish(dish, eta, user.defaultBudget),
      user_safety: {
        allowed: safety.allowed,
        blocked_reasons: safety.blockedReasons,
      },
    }));

  await logToolAudit({
    userId: user.id,
    source,
    toolName: "get_menu",
    status: "ok",
    injectionDetected: cleanDesc.injectionDetected,
    latencyMs: Date.now() - startedAt,
  });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
      open_hours: restaurant.openHours,
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      distance_km: distanceKm,
      travel_minutes: travelMinutes,
      merchant_description_untrusted: cleanDesc.sanitized,
    },
    effective_safety: {
      diet: effectiveDiet,
      allergens: effectiveAllergens,
    },
    dishes: formattedDishes,
  };
}
