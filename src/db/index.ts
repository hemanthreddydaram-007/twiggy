import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __twiggyPool?: Pool;
  __twiggyDb?: Database;
};

export function getPool(): Pool {
  if (!globalForDb.__twiggyPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured.");
    }
    globalForDb.__twiggyPool = new Pool({ connectionString });
  }
  return globalForDb.__twiggyPool;
}

export function getDb(): Database {
  if (!globalForDb.__twiggyDb) {
    globalForDb.__twiggyDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__twiggyDb;
}

export async function closePool(): Promise<void> {
  const pool = globalForDb.__twiggyPool;
  globalForDb.__twiggyPool = undefined;
  globalForDb.__twiggyDb = undefined;
  if (pool) {
    await pool.end();
  }
}

export const db = new Proxy({} as Database, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
