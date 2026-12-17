import "server-only";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import fs from "node:fs";
import path from "node:path";
import * as schema from "@/db/schema";
import { PRESETS } from "@/db/seed/presets";

export type Db = BetterSQLite3Database<typeof schema>;

export const DATA_DIR = path.join(process.cwd(), "data");
export const DB_PATH = path.join(DATA_DIR, "harkness.db");
export const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");

function open(file: string): Db {
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

/** Opens a database, applies all migrations, and upserts presets (tests use ":memory:"). */
export function createDb(file: string): Db {
  const db = open(file);
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  seedPresets(db);
  return db;
}

export function seedPresets(db: Db) {
  db.transaction((tx) => {
    for (const p of PRESETS) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- id is the conflict target, not updated
      const { id, ...settings } = p;
      tx.insert(schema.presets).values(p).onConflictDoUpdate({ target: schema.presets.id, set: settings }).run();
    }
  });
}

// One connection per server process; survives dev hot reloads.
const globalForDb = globalThis as unknown as { harknessDb?: Db };

export function getDb(): Db {
  if (!globalForDb.harknessDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    globalForDb.harknessDb = createDb(DB_PATH);
  }
  return globalForDb.harknessDb;
}
