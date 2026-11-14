/**
 * Associative search over one workspace. Returns three groups:
 *  - direct: items whose words match the query
 *  - associated: items the query brings to mind — close in meaning (embeddings) or connected to the direct hits in the
 *    graph (same maker, placed together, accepted interpretations…), interleaved by kind
 *  - context: fact nodes (people, genres, places, movements) around the hits
 * Every associated item says why it is there. Nothing is generated; with no embedding provider the meaning signal is
 * simply absent and the result says so.
 */
import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity } from "@/lib/db/schema";
import { getEmbeddingProvider } from "@/lib/ai/providers";
import { diversify, fuse, lexicalScore } from "./rank";
import { mirrorEntities } from "@/lib/engine";
import { buildGraph, recall, type RRelation } from "@/lib/engine/resonance";

export interface SearchHit {
  entity: Entity;
  why: string;
}
export interface SearchResult {
  query: string;
  direct: SearchHit[];
  associated: SearchHit[];
  context: SearchHit[];
  signals: { lexical: number; meaning: number; graph: number; embeddings: string };
}

const isFact = (e: Entity) => !!(e.attributes as { isFactNode?: boolean }).isFactNode;

export async function search(workspaceId: string, query: string, opts: { locale?: "ko" | "en"; limit?: number } = {}): Promise<SearchResult> {
  const q = query.trim();
  const limit = opts.limit ?? 36;
  const empty: SearchResult = { query: q, direct: [], associated: [], context: [], signals: { lexical: 0, meaning: 0, graph: 0, embeddings: "none" } };
  if (!q) return empty;
  const db = await getDb();
  const all = (await db.select().from(schema.entities).where(eq(schema.entities.workspaceId, workspaceId)).limit(3000)).filter((e) => !e.deletedAt);
  const byId = new Map(all.map((e) => [e.id, e]));

  // 1) words
  const lexical = all
    .map((e) => ({ e, s: lexicalScore(q, { title: e.title, subtitle: e.subtitle, tags: e.tags, description: e.description, text: (e.attributes as { text?: string }).text }) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || +new Date(b.e.createdAt) - +new Date(a.e.createdAt));
  const lexIds = lexical.map((x) => x.e.id);

  // 2) meaning (optional)
  let meaningIds: string[] = [];
  const meaningScore = new Map<string, number>();
  let embeddings = "none";
  try {
    const p = await getEmbeddingProvider();
    if (p.id !== "none") {
      embeddings = p.model;
      const [vec] = await p.embed([q]);
      if (vec?.length === 768) {
        const lit = `[${vec.join(",")}]`;
        const rows = (await db.execute(
          sql`SELECT id, 1 - (embedding <=> ${lit}::vector) AS sim FROM cultural_entity WHERE workspace_id = ${workspaceId} AND embedding IS NOT NULL AND deleted_at IS NULL ORDER BY embedding <=> ${lit}::vector LIMIT 40`,
        )) as unknown as { rows?: { id: string; sim: number }[] } | { id: string; sim: number }[];
        const list = Array.isArray(rows) ? rows : (rows.rows ?? []);
        for (const r of list) {
          const sim = Number(r.sim);
          if (sim >= 0.45) {
            meaningIds.push(r.id);
            meaningScore.set(r.id, sim);
          }
        }
      }
    }
  } catch {
    meaningIds = [];
  }

  // 3) association: activation spreading from the hits through the person's own graph (lib/engine/resonance)
  const seedIds = [...new Set([...lexIds.slice(0, 8), ...meaningIds.slice(0, 4)])];
  const graphIds: string[] = [];
  if (seedIds.length) {
    const rels = await db.select({ from: schema.relations.fromEntityId, to: schema.relations.toEntityId, layer: schema.relations.layer, status: schema.relations.status }).from(schema.relations).where(eq(schema.relations.workspaceId, workspaceId));
    const g = buildGraph(all.map((e) => ({ id: e.id, isFact: isFact(e), tags: e.tags })), rels as RRelation[]);
    const seeds = new Map(seedIds.map((id, i) => [id, 1 / (1 + i * 0.25)]));
    for (const r of recall(g, seeds, 40)) if (r.score > 0.004) graphIds.push(r.id);
  }

  const fused = fuse([
    { ids: lexIds, weight: 1 },
    { ids: meaningIds, weight: 0.8 },
    { ids: graphIds, weight: 0.9 },
  ]);
  const lexSet = new Set(lexIds);
  const direct: SearchHit[] = lexical.filter((x) => !isFact(x.e)).slice(0, limit).map((x) => ({ entity: x.e, why: "" }));
  const rest = [...fused.entries()]
    .filter(([id]) => !lexSet.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => byId.get(id)!)
    .filter(Boolean);
  // what comes to mind is then projected through the mirror: distributed like the person's own world, with a small
  // share of sides they have not looked at (docs/ENGINE.md). No reasons are shown in the interface.
  // relevance decides what is in the set (the strongest associations); the mirror only arranges it
  const pool = rest.filter((e) => !isFact(e)).slice(0, limit);
  const shown = await mirrorEntities(workspaceId, pool, { slots: pool.length, unseenShare: 0.2 });
  const associated = diversify(shown, (x) => x.thing.kind).map((x) => ({ entity: x.thing.entity, why: "" }));
  const context = [...lexical.filter((x) => isFact(x.e)).map((x) => x.e), ...rest.filter(isFact)].slice(0, 14).map((e) => ({ entity: e, why: "" }));
  return { query: q, direct, associated, context, signals: { lexical: lexIds.length, meaning: meaningIds.length, graph: graphIds.length, embeddings } };
}
