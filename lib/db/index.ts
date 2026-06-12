import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Lazy singleton: clear error when DATABASE_URL is missing, and one
 * connection pool across dev hot-reloads.
 */
const globalForDb = globalThis as unknown as {
  __ctDb?: ReturnType<typeof createDb>;
};

function createDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set — configure it in .env");
  }
  const client = postgres(connectionString, { max: 10 });
  return drizzle(client, { schema });
}

export const db = new Proxy({} as ReturnType<typeof createDb>, {
  get(_target, prop) {
    globalForDb.__ctDb ??= createDb();
    return globalForDb.__ctDb[prop as keyof ReturnType<typeof createDb>];
  },
});
