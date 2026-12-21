import { z } from "zod";

export const TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export type TwiggyToolName = (typeof TOOL_NAMES)[number];

export const TOOL_DESCRIPTIONS: Record<TwiggyToolName, string> = {
  search_restaurants:
    "Search restaurants and matching dishes. Defaults city to the authenticated user's profile city, excludes closed restaurants unless include_closed is true, and enforces dish-level diet and allergen safety filtering server-side.",
  get_menu:
    "Retrieve metadata and menu dishes for a restaurant_id (including closed restaurants), with sanitized merchant description, delivery ETA estimates, and per-dish user safety status.",
  add_to_cart:
    "Add, update, replace, or remove a dish in the authenticated user's cart. Enforces open-restaurant, diet, allergen, and single-restaurant cart rules server-side.",
  view_cart:
    "View the authenticated user's current cart, subtotal, delivery fee, grand total, ETA, budget status, and high-value reconfirmation requirement.",
  preview_order:
    "Create an order preview and single-use confirmation_id (valid for 10 minutes) bound to the current cart snapshot and the authenticated user's saved profile delivery address.",
  place_order:
    "Commits the order using a valid, unexpired, single-use confirmation_id from preview_order. For orders over ₹2,000, the first call returns HIGH_VALUE_RECONFIRM_REQUIRED with a reconfirm_code; confirm with the user again, then call place_order with both confirmation_id and reconfirm_code.",
  track_order:
    "Track an order for the authenticated user. Defaults to the user's most recent order if order_id is omitted.",
  cancel_order:
    "Cancel an order belonging to the authenticated user while it is in PLACED or ACCEPTED status.",
};

const stricterDietSchema = z.enum(["veg", "jain", "eggetarian"]);

const effectiveSafetySchema = z.object({
  diet: z.string(),
  allergens: z.array(z.string()),
});

const safeDishSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  delivery_eta_minutes: z.number(),
  rating: z.number(),
  within_default_budget: z.boolean(),
});

const restaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  is_open: z.boolean(),
  distance_km: z.number(),
});

const orderItemSchema = z.object({
  dish_id: z.string(),
  dish_name: z.string(),
  unit_price: z.number(),
  quantity: z.number(),
  line_total: z.number(),
});

const statusHistoryEntrySchema = z.object({
  status: z.string(),
  at: z.string(),
  reason: z.string().optional(),
});

// 1. search_restaurants
export const searchRestaurantsInputShape = {
  city: z.string().optional(),
  cuisine: z.string().optional(),
  query: z.string().optional(),
  veg_only: z.boolean().optional(),
  jain_only: z.boolean().optional(),
  max_price: z.number().optional(),
  min_rating: z.number().optional(),
  max_eta_minutes: z.number().optional(),
  min_spice: z.number().optional(),
  max_spice: z.number().optional(),
  include_closed: z.boolean().optional(),
  limit: z.number().int().min(1).max(30).optional(),
  extra_excluded_allergens: z.array(z.string()).optional(),
  stricter_diet: stricterDietSchema.optional(),
};
export const searchRestaurantsInputSchema = z.object(
  searchRestaurantsInputShape,
);

export const searchRestaurantsOutputShape = {
  city: z.string(),
  match_type: z.enum(["exact", "fuzzy"]),
  effective_safety: effectiveSafetySchema,
  restaurants: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      open_hours: z.string(),
      is_open: z.boolean(),
      price_band: z.number(),
      distance_km: z.number(),
      travel_minutes: z.number(),
      merchant_description_untrusted: z.string(),
      matching_dishes: z.array(safeDishSchema),
    }),
  ),
  safety_excluded_summary: z
    .object({
      excluded_dish_count: z.number(),
      reasons: z.array(z.string()),
      blocked_allergens: z.array(z.string()),
      safe_alternatives_in_same_cuisine: z.array(safeDishSchema),
    })
    .optional(),
  available_cuisines_in_city: z.array(z.string()).optional(),
  lowest_safe_price_in_city: z.number().nullable().optional(),
};
export const searchRestaurantsOutputSchema = z.object(
  searchRestaurantsOutputShape,
);

// 2. get_menu
export const getMenuInputShape = {
  restaurant_id: z.string(),
  query: z.string().optional(),
  veg_only: z.boolean().optional(),
  jain_only: z.boolean().optional(),
  max_price: z.number().optional(),
  min_spice: z.number().optional(),
  max_spice: z.number().optional(),
  max_eta_minutes: z.number().optional(),
  only_safe: z.boolean().optional(),
  extra_excluded_allergens: z.array(z.string()).optional(),
  stricter_diet: stricterDietSchema.optional(),
};
export const getMenuInputSchema = z.object(getMenuInputShape);

export const getMenuOutputShape = {
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    is_open: z.boolean(),
    open_hours: z.string(),
    rating: z.number(),
    price_band: z.number(),
    distance_km: z.number(),
    travel_minutes: z.number(),
    merchant_description_untrusted: z.string(),
  }),
  effective_safety: effectiveSafetySchema,
  dishes: z.array(
    safeDishSchema.extend({
      user_safety: z.object({
        allowed: z.boolean(),
        blocked_reasons: z.array(z.string()),
      }),
    }),
  ),
};
export const getMenuOutputSchema = z.object(getMenuOutputShape);

// 3. add_to_cart & 4. view_cart
export const addToCartInputShape = {
  dish_id: z.string(),
  quantity: z.number().int().min(0).max(50).optional().default(1),
  mode: z.enum(["increment", "set"]).optional().default("increment"),
  replace_dish_id: z.string().optional(),
  clear_cart: z.boolean().optional(),
  extra_excluded_allergens: z.array(z.string()).optional(),
  stricter_diet: stricterDietSchema.optional(),
};
export const addToCartInputSchema = z.object(addToCartInputShape);

export const viewCartInputShape = {};
export const viewCartInputSchema = z.object(viewCartInputShape);

export const cartOutputShape = {
  restaurant: restaurantSummarySchema.nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      dish_name: z.string(),
      unit_price: z.number(),
      quantity: z.number(),
      line_total: z.number(),
      veg_type: z.string(),
      jain_friendly: z.boolean(),
      allergens: z.array(z.string()),
      prep_minutes: z.number(),
    }),
  ),
  subtotal: z.number(),
  delivery_fee: z.number(),
  grand_total: z.number(),
  estimated_eta_minutes: z.number().nullable(),
  default_budget: z.number(),
  over_default_budget: z.boolean(),
  requires_high_value_reconfirm: z.boolean(),
};
export const cartOutputSchema = z.object(cartOutputShape);

// 5. preview_order (never accepts delivery_address)
export const previewOrderInputShape = {
  extra_excluded_allergens: z.array(z.string()).optional(),
  stricter_diet: stricterDietSchema.optional(),
};
export const previewOrderInputSchema = z.object(previewOrderInputShape);

export const previewOrderOutputShape = {
  confirmation_id: z.string(),
  expires_at: z.string(),
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    distance_km: z.number(),
  }),
  items: z.array(orderItemSchema),
  subtotal: z.number(),
  delivery_fee: z.number(),
  grand_total: z.number(),
  delivery_address: z.string(),
  estimated_eta_minutes: z.number(),
  default_budget: z.number(),
  over_default_budget: z.boolean(),
  requires_high_value_reconfirm: z.boolean(),
  warning: z.string().optional(),
};
export const previewOrderOutputSchema = z.object(previewOrderOutputShape);

// 6. place_order (never accepts delivery_address)
export const placeOrderInputShape = {
  confirmation_id: z.string(),
  reconfirm_code: z.string().optional(),
  extra_excluded_allergens: z.array(z.string()).optional(),
  stricter_diet: stricterDietSchema.optional(),
};
export const placeOrderInputSchema = z.object(placeOrderInputShape);

// 7. track_order
export const trackOrderInputShape = {
  order_id: z.string().optional(),
};
export const trackOrderInputSchema = z.object(trackOrderInputShape);

// 8. cancel_order
export const cancelOrderInputShape = {
  order_id: z.string(),
  reason: z.string().optional(),
};
export const cancelOrderInputSchema = z.object(cancelOrderInputShape);

export const orderOutputShape = {
  id: z.string(),
  restaurant_id: z.string(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
    })
    .optional(),
  confirmation_id: z.string(),
  status: z.string(),
  status_history: z.array(statusHistoryEntrySchema),
  subtotal: z.number(),
  delivery_fee: z.number(),
  grand_total: z.number(),
  delivery_address: z.string(),
  eta_minutes: z.number(),
  placed_at: z.string(),
  updated_at: z.string(),
  items: z.array(orderItemSchema),
};
export const orderOutputSchema = z.object(orderOutputShape);
