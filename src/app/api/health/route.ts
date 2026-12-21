import { count } from "drizzle-orm";
import { db } from "@/db";
import { dishes, restaurants } from "@/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const [[restaurantCount], [dishCount]] = await Promise.all([
      db.select({ value: count() }).from(restaurants),
      db.select({ value: count() }).from(dishes),
    ]);

    return Response.json(
      {
        status: "ok",
        db: "connected",
        restaurants: Number(restaurantCount?.value ?? 0),
        dishes: Number(dishCount?.value ?? 0),
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch {
    return Response.json(
      {
        status: "error",
        db: "disconnected",
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
