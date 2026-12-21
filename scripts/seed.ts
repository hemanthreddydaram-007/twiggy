import dotenv from "dotenv";
import fs from "node:fs/promises";
import path from "node:path";
import { count, sql } from "drizzle-orm";
import { CITY_CENTROIDS } from "../src/lib/constants";
import { getDb, getPool } from "../src/db";
import { apiTokens, dishes, restaurants, users } from "../src/db/schema";
import { generateBearerToken, hashPassword } from "../src/server/auth/crypto";

dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

const DEMO_USERS = [
  {
    email: "veg.demo@twiggy.app",
    password: "TwiggyDemo123!",
    name: "Aarav (Veg Demo)",
    city: "Bengaluru" as const,
    diet: "veg",
    allergens: ["peanut"],
    defaultBudget: 500,
  },
  {
    email: "jain.demo@twiggy.app",
    password: "TwiggyDemo123!",
    name: "Meera (Jain Demo)",
    city: "Mumbai" as const,
    diet: "jain",
    allergens: [],
    defaultBudget: 500,
  },
  {
    email: "nonveg.demo@twiggy.app",
    password: "TwiggyDemo123!",
    name: "Karthik (Non-Veg Demo)",
    city: "Chennai" as const,
    diet: "nonveg",
    allergens: ["shellfish"],
    defaultBudget: 600,
  },
];

const DISH_BATCH_SIZE = 500;

async function readJsonArray<T>(relativePath: string): Promise<T[]> {
  const fullPath = path.resolve(process.cwd(), relativePath);
  const raw = await fs.readFile(fullPath, "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected JSON array in ${relativePath}`);
  }
  return parsed as T[];
}

async function main() {
  const rawRestaurants = await readJsonArray<RawRestaurant>(
    "data/restaurants.json",
  );
  const rawDishes = await readJsonArray<RawDish>("data/dishes.json");

  const db = getDb();

  if (rawRestaurants.length > 0) {
    await db
      .insert(restaurants)
      .values(
        rawRestaurants.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        })),
      )
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });
  }

  for (let i = 0; i < rawDishes.length; i += DISH_BATCH_SIZE) {
    const batch = rawDishes.slice(i, i + DISH_BATCH_SIZE);
    await db
      .insert(dishes)
      .values(
        batch.map((d) => ({
          id: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level,
          allergens: d.allergens,
          price: d.price,
          prepMinutes: d.prep_minutes,
          rating: d.rating,
        })),
      )
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  let newUsersCreated = 0;
  for (const demo of DEMO_USERS) {
    const centroid = CITY_CENTROIDS[demo.city];
    const [inserted] = await db
      .insert(users)
      .values({
        email: demo.email,
        passwordHash: hashPassword(demo.password),
        name: demo.name,
        city: demo.city,
        address: centroid.defaultAddress,
        lat: centroid.lat,
        lng: centroid.lng,
        diet: demo.diet,
        allergens: demo.allergens,
        defaultBudget: demo.defaultBudget,
        isEvalUser: false,
      })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });

    if (inserted) {
      newUsersCreated += 1;
      const { hash } = generateBearerToken();
      await db.insert(apiTokens).values({
        userId: inserted.id,
        tokenHash: hash,
        label: "default",
      });
    }
  }

  const [[restaurantCount], [dishCount], [userCount]] = await Promise.all([
    db.select({ value: count() }).from(restaurants),
    db.select({ value: count() }).from(dishes),
    db.select({ value: count() }).from(users),
  ]);

  console.log(
    JSON.stringify({
      restaurants: Number(restaurantCount?.value ?? 0),
      dishes: Number(dishCount?.value ?? 0),
      users: Number(userCount?.value ?? 0),
      newDemoUsersCreated: newUsersCreated,
    }),
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (process.env.DATABASE_URL) {
      await getPool().end();
    }
  });
