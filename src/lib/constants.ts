export const CANONICAL_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type CanonicalCity = (typeof CANONICAL_CITIES)[number];

export const CITY_CENTROIDS: Record<
  CanonicalCity,
  { lat: number; lng: number; defaultAddress: string }
> = {
  Bengaluru: {
    lat: 12.96801,
    lng: 77.58709,
    defaultAddress: "MG Road, Bengaluru",
  },
  Mumbai: {
    lat: 19.05897,
    lng: 72.87822,
    defaultAddress: "Bandra Kurla Complex, Mumbai",
  },
  Delhi: {
    lat: 28.62248,
    lng: 77.21457,
    defaultAddress: "Connaught Place, Delhi",
  },
  Hyderabad: {
    lat: 17.38923,
    lng: 78.48036,
    defaultAddress: "Banjara Hills, Hyderabad",
  },
  Chennai: {
    lat: 13.06893,
    lng: 80.27467,
    defaultAddress: "Nungambakkam, Chennai",
  },
  Pune: {
    lat: 18.51159,
    lng: 73.87447,
    defaultAddress: "Koregaon Park, Pune",
  },
};

export const CANONICAL_DIETS = [
  "veg",
  "jain",
  "eggetarian",
  "nonveg",
] as const;

export type CanonicalDiet = (typeof CANONICAL_DIETS)[number];

export const CANONICAL_ALLERGENS = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
] as const;

export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MINUTES = 10;
export const TRAVEL_MINUTES_PER_KM = 2.0;
export const MIN_TRAVEL_MINUTES = 4;
export const DEFAULT_BUDGET_INR = 500;
