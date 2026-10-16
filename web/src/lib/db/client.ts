/**
 * Database client. Two drivers behind one Drizzle API:
 *  - `pg` when DATABASE_URL is set (PostgreSQL + pgvector)
 *  - embedded PGlite (WASM Postgres with the vector extension) otherwise, file-backed under ./data/pglite
 *    or in-memory when MOTIVE_DB=memory (tests).
 * Migrations in ./drizzle are applied on first use in both modes.
 */
import path from "node:path";
import fs from "node:fs";
import * as schema from "./schema";

export type Db = import("drizzle-orm/pg-core").PgDatabase<
  import("drizzle-orm/pg-core").PgQueryResultHKT,
  typeof schema
>;

type Holder = { db?: Db; ready?: Promise<Db> };
const g = globalThis as unknown as { __motiveDb?: Holder };
const holder: Holder = (g.__motiveDb ??= {});

const MIGRATIONS = path.resolve(process.cwd(), "drizzle");

async function createPg(): Promise<Db> {
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query("CREATE EXTENSION IF NOT EXISTS vector");
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}

async function createPglite(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { vector } = await import("@electric-sql/pglite-pgvector");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const mode = process.env.MOTIVE_DB ?? "file";
  let dataDir: string | undefined;
  if (mode !== "memory") {
    dataDir = process.env.MOTIVE_DATA_DIR
      ? path.resolve(process.env.MOTIVE_DATA_DIR, "pglite")
      : path.resolve(process.cwd(), "data", "pglite");
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const client = await PGlite.create({ dataDir, extensions: { vector } });
  await client.exec("CREATE EXTENSION IF NOT EXISTS vector");
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}

export function getDb(): Promise<Db> {
  if (holder.db) return Promise.resolve(holder.db);
  if (!holder.ready) {
    holder.ready = (process.env.DATABASE_URL ? createPg() : createPglite()).then((db) => {
      holder.db = db;
      return db;
    });
  }
  return holder.ready;
}

export function dbDriverName(): "postgres" | "pglite" {
  return process.env.DATABASE_URL ? "postgres" : "pglite";
}

export { schema };
