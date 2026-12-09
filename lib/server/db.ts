import "server-only";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import * as schema from "@/db/schema";
import { dataDir } from "@/lib/server/env";

export type Db = BetterSQLite3Database<typeof schema>;

export const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

/** Opens a database and applies all migrations (tests use ":memory:"). */
export function createDb(file: string): Db {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  return db;
}

// One connection per server process; survives dev hot reloads.
const globalForDb = globalThis as unknown as { fysmDb?: Db };

export function getDb(): Db {
  if (!globalForDb.fysmDb) {
    const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), dataDir());
    fs.mkdirSync(dir, { recursive: true });
    globalForDb.fysmDb = createDb(path.join(dir, "fysm.db"));
  }
  return globalForDb.fysmDb;
}

/** For tests: swap in a fresh in-memory database. */
export function setDbForTests(db: Db | null) {
  globalForDb.fysmDb = db ?? undefined;
}
