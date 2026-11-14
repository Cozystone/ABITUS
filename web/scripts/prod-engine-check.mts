/**
 * Runs the pure engine on the owner's production archive, read only: the portrait's mix, today's state seeds, the
 * trends and the strongest threads. SELECT only, inside a READ ONLY transaction. From web/: npx tsx scripts/prod-engine-check.mts
 */
import { readFileSync } from "node:fs";
import pg from "pg";
import { portrait, type Thing } from "../src/lib/engine/mirror";
import { isBulk, keepWeight, keptAt } from "../src/lib/engine/provenance";
import { stateSeeds } from "../src/lib/engine/today";
import { trends } from "../src/lib/engine/trends";

const url = /^DATABASE_URL="?([^"\n]+)"?/m.exec(readFileSync(".env.local", "utf8"))?.[1];
if (!url) throw new Error("DATABASE_URL not found in .env.local");
const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query("BEGIN TRANSACTION READ ONLY");
const ws = (await client.query(`SELECT workspace_id FROM connected_account WHERE provider = 'youtube' LIMIT 1`)).rows[0]?.workspace_id;
const rows = (await client.query(`SELECT id, kind, title, tags, attributes, external_ids, created_at FROM cultural_entity WHERE workspace_id = $1 AND deleted_at IS NULL`, [ws])).rows;
await client.query("ROLLBACK");
await client.end();

const things: Thing[] = rows.map((r) => {
  const e = { createdAt: r.created_at, attributes: r.attributes, externalIds: r.external_ids };
  const a = r.attributes as { channel?: unknown };
  return { id: r.id, kind: r.kind, title: r.title, tags: r.tags ?? [], facets: typeof a.channel === "string" ? [a.channel] : [], createdAt: keptAt(e), weight: keepWeight(e), bulk: isBulk(e) };
});
const now = new Date();
const p = portrait(things, []);
const pct = (n: number) => `${Math.round(n * 100)}%`;
console.log("things:", things.length);
console.log("raw mix:", Object.entries(things.reduce<Record<string, number>>((m, t) => ((m[t.kind] = (m[t.kind] ?? 0) + 1), m), {})).map(([k, n]) => `${k} ${pct(n / things.length)}`).join(", "));
console.log("portrait mix:", [...p.kinds.entries()].map(([k, s]) => `${k} ${pct(s)}`).join(", "));
console.log("weights:", Object.entries(things.reduce<Record<string, number>>((m, t) => ((m[String(t.weight)] = (m[String(t.weight)] ?? 0) + 1), m), {})).map(([w, n]) => `${w}×${n}`).join(", "));
const seeds = stateSeeds(things, [], p, now);
console.log(`state seeds (last 14 days): ${seeds.size}`);
const tr = trends(things, now, { skip: new Set(["video", "music"]) });
console.log(`windows: recent ${tr.recentCount}, before ${tr.beforeCount}`);
const line = (t: (typeof tr.rising)[number]) => `${t.label} (${pct(t.before)} → ${pct(t.recent)}${t.fresh ? ", new" : ""}, ${t.ids.length})`;
console.log("rising:", tr.rising.map(line).join(" | ") || "-");
console.log("fading:", tr.fading.map(line).join(" | ") || "-");
const top = [...p.facets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([w, n]) => `${w} ${n.toFixed(1)}`);
console.log("threads:", top.join(" | "));
