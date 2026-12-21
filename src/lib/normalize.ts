import {
  CANONICAL_CITIES,
  type CanonicalCity,
  type CanonicalDiet,
} from "./constants";
import { AppError } from "./errors";

const DIET_ALIASES: Record<string, CanonicalDiet> = {
  veg: "veg",
  vegetarian: "veg",
  jain: "jain",
  eggetarian: "eggetarian",
  egg: "eggetarian",
  nonveg: "nonveg",
  "non-veg": "nonveg",
  "non veg": "nonveg",
  non_veg: "nonveg",
};

const ALLERGEN_ALIASES: Record<string, string> = {
  peanuts: "peanut",
  nuts: "tree_nut",
  "tree nuts": "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  eggs: "egg",
  milk: "dairy",
  lactose: "dairy",
  cheese: "dairy",
  wheat: "gluten",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
};

const CITY_ALIASES: Record<string, CanonicalCity> = {
  bangalore: "Bengaluru",
  blr: "Bengaluru",
  bombay: "Mumbai",
  "new delhi": "Delhi",
  ncr: "Delhi",
  madras: "Chennai",
  poona: "Pune",
};

export function normalizeDiet(input: string): CanonicalDiet {
  const key = input.trim().toLowerCase().replace(/\s+/g, " ");
  const normalized = DIET_ALIASES[key];
  if (!normalized) {
    throw new AppError(
      "VALIDATION_ERROR",
      400,
      `Unrecognized diet "${input}". Expected one of: veg, jain, eggetarian, nonveg.`,
      { input },
    );
  }
  return normalized;
}

export function normalizeAllergens(input?: string[] | null): string[] {
  if (!input || input.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  for (const raw of input) {
    const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (!key) {
      continue;
    }
    seen.add(ALLERGEN_ALIASES[key] ?? key);
  }

  return Array.from(seen);
}

export function normalizeCity(input?: string | null): CanonicalCity {
  if (!input || input.trim() === "") {
    return "Bengaluru";
  }

  const key = input.trim().toLowerCase().replace(/\s+/g, " ");
  const aliasMatch = CITY_ALIASES[key];
  if (aliasMatch) {
    return aliasMatch;
  }

  const exactMatch = CANONICAL_CITIES.find((city) => city.toLowerCase() === key);
  if (exactMatch) {
    return exactMatch;
  }

  throw new AppError(
    "VALIDATION_ERROR",
    400,
    `Unrecognized city "${input}". Supported cities: ${CANONICAL_CITIES.join(", ")}.`,
    { input },
  );
}
