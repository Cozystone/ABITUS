/**
 * Entity embeddings (pgvector) and embedding-similarity relation candidates.
 * Embeddings are derived data: they are stored next to the entity with the model name, never shown as facts,
 * and every similarity candidate carries the cosine score and model as evidence.
 */
import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { getEmbeddingProvider } from "./providers";
import type { Entity } from "@/lib/db/schema";
import type { RelationCandidate } from "@/lib/ontology/rules";

/** Text that represents an entity for embedding: what it is, not internal bookkeeping. */
export function entityText(e: Pick<Entity, "kind" | "title" | "subtitle" | "description" | "year" | "tags" | "attributes">): string {
  const attrs = Object.entries(e.attributes ?? {})
    .filter(([k, v]) => !["isFactNode", "derivedFrom", "thumbKey", "displayKey", "oembed", "url", "mime", "width", "height", "sha256", "releaseId", "durationMs"].includes(k) && v !== null)
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${Array.isArray(v) ? v.slice(0, 6).join(", ") : typeof v === "object" ? "" : String(v)}`)
    .filter((s) => !s.endsWith(": "))
    .slice(0, 10);
  return [`${e.kind}: ${e.title}`, e.subtitle, e.year ? `year ${e.year}` : null, e.description?.slice(0, 600), e.tags?.length ? `tags: ${e.tags.slice(0, 8).join(", ")}` : null, ...attrs]
    .filter(Boolean)
    .join("\n");
}

/** Embed one entity and store the vector. Returns false when no embedding provider is available. */
export async function embedEntity(entity: Entity): Promise<boolean> {
  const p = await getEmbeddingProvider();
  if (p.id === "none") return false;
  const [vec] = await p.embed([entityText(entity)]);
  if (!vec || vec.length !== 768) return false;
  const db = await getDb();
  await db.update(schema.entities).set({ embedding: vec, embeddingModel: `${p.id}/${p.model}` }).where(eq(schema.entities.id, entity.id));
  return true;
}

/** Embed every entity in a workspace that has no vector yet (or was embedded by another model). */
export async function backfillEmbeddings(workspaceId: string, limit = 200): Promise<{ embedded: number; provider: string; model: string }> {
  const p = await getEmbeddingProvider();
  if (p.id === "none") return { embedded: 0, provider: "none", model: "none" };
  const db = await getDb();
  const tag = `${p.id}/${p.model}`;
  const rows = await db
    .select()
    .from(schema.entities)
    .where(and(eq(schema.entities.workspaceId, workspaceId), isNull(schema.entities.deletedAt), sql`(${schema.entities.embedding} IS NULL OR ${schema.entities.embeddingModel} IS DISTINCT FROM ${tag})`))
    .limit(limit);
  let embedded = 0;
  for (let i = 0; i < rows.length; i += 16) {
    const batch = rows.slice(i, i + 16);
    const vecs = await p.embed(batch.map(entityText));
    for (let j = 0; j < batch.length; j++) {
      const v = vecs[j];
      if (!v || v.length !== 768) continue;
      await db.update(schema.entities).set({ embedding: v, embeddingModel: tag }).where(eq(schema.entities.id, batch[j].id));
      embedded++;
    }
  }
  return { embedded, provider: p.id, model: p.model };
}

/**
 * Pairs of saved items whose embeddings are close (cosine distance via pgvector `<=>`).
 * Cross-kind pairs are the interesting ones for taste; same-kind pairs need a higher bar.
 */
export async function similarityCandidates(workspaceId: string, opts: { minCrossKind?: number; minSameKind?: number; limit?: number } = {}): Promise<RelationCandidate[]> {
  const minCross = opts.minCrossKind ?? 0.62;
  const minSame = opts.minSameKind ?? 0.75;
  const db = await getDb();
  const rows = await db.execute(sql`
    SELECT a.id AS a_id, b.id AS b_id, a.kind AS a_kind, b.kind AS b_kind, a.embedding_model AS model,
           1 - (a.embedding <=> b.embedding) AS similarity
    FROM cultural_entity a JOIN cultural_entity b ON a.id < b.id
    WHERE a.workspace_id = ${workspaceId} AND b.workspace_id = ${workspaceId}
      AND a.embedding IS NOT NULL AND b.embedding IS NOT NULL
      AND a.deleted_at IS NULL AND b.deleted_at IS NULL
      AND a.privacy <> 'excluded_from_ai' AND b.privacy <> 'excluded_from_ai'
      AND coalesce((a.attributes->>'isFactNode')::boolean, false) = false
      AND coalesce((b.attributes->>'isFactNode')::boolean, false) = false
      AND lower(a.title) <> lower(b.title)
    ORDER BY similarity DESC
    LIMIT ${opts.limit ?? 60}`);
  const list = (Array.isArray(rows) ? rows : (rows as { rows: unknown[] }).rows) as { a_id: string; b_id: string; a_kind: string; b_kind: string; model: string; similarity: number }[];
  const out: RelationCandidate[] = [];
  for (const r of list) {
    const s = Number(r.similarity);
    const cross = r.a_kind !== r.b_kind;
    if (s < (cross ? minCross : minSame)) continue;
    out.push({
      fromEntityId: r.a_id,
      toEntityId: r.b_id,
      predicate: "semantically_similar",
      layer: "interpretation",
      confidence: Math.min(0.9, Math.round(s * 100) / 100),
      evidence: { kind: "embedding", detail: `cosine similarity ${s.toFixed(2)} (${r.model})${cross ? " across domains" : ""}` },
    });
  }
  return out;
}
