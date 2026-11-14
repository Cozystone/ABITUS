/**
 * Read-only look at production after a sync: connected accounts, the last import jobs, what the archive holds.
 * SELECT statements only, inside a READ ONLY transaction; prints counts and titles, never tokens.
 * Run from web/: node scripts/prod-read.mjs
 */
import { readFileSync } from "node:fs";
import pg from "pg";

const url = /^DATABASE_URL="?([^"\n]+)"?/m.exec(readFileSync(".env.local", "utf8"))?.[1];
if (!url) throw new Error("DATABASE_URL not found in .env.local");
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query("BEGIN TRANSACTION READ ONLY");
const q = async (text, params = []) => (await client.query(text, params)).rows;

const acc = await q(`SELECT workspace_id, provider, status, last_sync_at, last_error, scopes, meta FROM connected_account ORDER BY created_at DESC LIMIT 5`);
console.log("accounts:", JSON.stringify(acc.map((a) => ({ provider: a.provider, status: a.status, last_sync_at: a.last_sync_at, last_error: a.last_error, scopes: a.scopes, lastSync: a.meta?.lastSync ?? null }))));
console.log("jobs:", JSON.stringify(await q(`SELECT source, status, total, processed, created, duplicates, failed, skipped, notes, errors, created_at FROM import_job ORDER BY created_at DESC LIMIT 5`)));
const w = acc.find((a) => a.provider === "youtube")?.workspace_id;
if (w) {
  console.log("kinds:", JSON.stringify(await q(`SELECT kind, count(*)::int n, count(cover_url)::int covers FROM cultural_entity WHERE workspace_id = $1 AND deleted_at IS NULL GROUP BY kind ORDER BY n DESC`, [w])));
  console.log("playlists:", JSON.stringify(await q(`SELECT attributes->>'playlist' playlist, attributes->>'playlistId' id, count(*)::int n, min(attributes->>'addedAt') first, max(attributes->>'addedAt') last FROM cultural_entity WHERE workspace_id = $1 AND deleted_at IS NULL AND attributes ? 'playlist' GROUP BY 1, 2 ORDER BY n DESC LIMIT 20`, [w])));
  console.log("years:", JSON.stringify(await q(`SELECT left(attributes->>'addedAt', 4) y, count(*)::int n FROM cultural_entity WHERE workspace_id = $1 AND deleted_at IS NULL AND attributes ? 'addedAt' GROUP BY 1 ORDER BY 1`, [w])));
  console.log("sample:", JSON.stringify(await q(`SELECT kind, left(title, 50) title, left(subtitle, 24) channel, attributes->>'playlist' playlist, cover_url IS NOT NULL cover FROM cultural_entity WHERE workspace_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 12`, [w])));
  console.log("weights:", JSON.stringify(await q(`SELECT coalesce(attributes->>'liked', '-') liked, attributes->>'categoryId' category, count(*)::int n FROM cultural_entity WHERE workspace_id = $1 AND deleted_at IS NULL GROUP BY 1, 2 ORDER BY n DESC LIMIT 12`, [w])));
}
await client.query("ROLLBACK");
await client.end();
