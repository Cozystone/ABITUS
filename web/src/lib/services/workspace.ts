/**
 * Workspace-scoped data services used by pages and route handlers.
 */
import "server-only";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import type { CanvasObject, Entity, Relation } from "@/lib/db/schema";
import { ruleCandidates, proximityCandidates, type RelationCandidate } from "@/lib/ontology/rules";
import { similarityCandidates } from "@/lib/ai/embeddings";
import { getStorage } from "@/lib/storage";

/** Normalise raw query results across the pg and pglite drivers. */
function rawRows<T>(res: unknown): T[] {
  if (Array.isArray(res)) return res as T[];
  const r = res as { rows?: T[] };
  return r.rows ?? [];
}

/**
 * When the person kept a thing: the provider's "added" date for imported things, else the row's date (the same rule
 * as keptAt in lib/engine/provenance.ts). An import made today must not look like a day's worth of keeping.
 */
const KEPT_AT = sql`(CASE WHEN attributes->>'addedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' THEN (attributes->>'addedAt')::timestamptz ELSE created_at END)`;

export async function listEntities(workspaceId: string, opts: { q?: string; kind?: string; limit?: number; includeFactNodes?: boolean; picksOnly?: boolean } = {}): Promise<Entity[]> {
  const db = await getDb();
  const conds = [eq(schema.entities.workspaceId, workspaceId), isNull(schema.entities.deletedAt)];
  if (opts.picksOnly) conds.push(sql`(coalesce(${schema.entities.attributes}->>'picked', '') = 'true' or (
    not jsonb_exists(${schema.entities.attributes}, 'importJobId') and
    not exists (select 1 from ${schema.sources} where ${schema.sources.id} = ${schema.entities.primarySourceId} and ${schema.sources.provider} like 'import:%')
  ))`);
  if (opts.kind) conds.push(eq(schema.entities.kind, opts.kind as Entity["kind"]));
  if (opts.q) {
    const like = `%${opts.q.replace(/[%_]/g, "")}%`;
    conds.push(or(sql`${schema.entities.title} ILIKE ${like}`, sql`${schema.entities.subtitle} ILIKE ${like}`, sql`${schema.entities.description} ILIKE ${like}`, sql`${schema.entities.tags}::text ILIKE ${like}`)!);
  }
  if (!opts.includeFactNodes) conds.push(sql`coalesce((${schema.entities.attributes}->>'isFactNode')::boolean, false) = false`);
  return db.select().from(schema.entities).where(and(...conds)).orderBy(sql`${KEPT_AT} DESC`).limit(opts.limit ?? 200);
}

export async function getEntity(workspaceId: string, id: string): Promise<Entity | null> {
  const db = await getDb();
  const rows = await db.select().from(schema.entities).where(and(eq(schema.entities.id, id), eq(schema.entities.workspaceId, workspaceId))).limit(1);
  return rows[0] ?? null;
}

export async function listRelations(workspaceId: string, entityIds?: string[]): Promise<Relation[]> {
  const db = await getDb();
  const conds = [eq(schema.relations.workspaceId, workspaceId)];
  if (entityIds?.length) conds.push(or(inArray(schema.relations.fromEntityId, entityIds), inArray(schema.relations.toEntityId, entityIds))!);
  return db.select().from(schema.relations).where(and(...conds)).orderBy(desc(schema.relations.createdAt)).limit(5000);
}

/** Recursive traversal up to `depth` hops from a start entity (SQL CTE, no graph DB). */
export async function neighborhood(workspaceId: string, startId: string, depth = 2): Promise<{ entities: Entity[]; relations: Relation[] }> {
  const db = await getDb();
  const d = Math.max(1, Math.min(3, depth));
  const rows = await db.execute(sql`
    WITH RECURSIVE walk(id, depth) AS (
      SELECT ${startId}::text, 0
      UNION
      SELECT CASE WHEN r.from_entity_id = w.id THEN r.to_entity_id ELSE r.from_entity_id END, w.depth + 1
      FROM entity_relation r JOIN walk w ON (r.from_entity_id = w.id OR r.to_entity_id = w.id)
      WHERE w.depth < ${d} AND r.workspace_id = ${workspaceId} AND r.status <> 'rejected'
    )
    SELECT DISTINCT id FROM walk
  `);
  const ids = rawRows<{ id: string }>(rows).map((r) => r.id);
  if (!ids.length) return { entities: [], relations: [] };
  const entities = await db.select().from(schema.entities).where(and(inArray(schema.entities.id, ids), isNull(schema.entities.deletedAt)));
  const relations = await db
    .select()
    .from(schema.relations)
    .where(and(eq(schema.relations.workspaceId, workspaceId), inArray(schema.relations.fromEntityId, ids), inArray(schema.relations.toEntityId, ids)));
  return { entities, relations };
}

export async function ensureDefaultCanvas(workspaceId: string) {
  const db = await getDb();
  const rows = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, workspaceId)).orderBy(schema.canvasDocuments.createdAt).limit(1);
  if (rows[0]) return rows[0];
  const [c] = await db.insert(schema.canvasDocuments).values({ id: newId("cnv"), workspaceId, name: "Main canvas" }).returning();
  return c;
}

export async function getCanvas(workspaceId: string, canvasId: string) {
  const db = await getDb();
  const [doc] = await db.select().from(schema.canvasDocuments).where(and(eq(schema.canvasDocuments.id, canvasId), eq(schema.canvasDocuments.workspaceId, workspaceId))).limit(1);
  if (!doc) return null;
  const objects = await db.select().from(schema.canvasObjects).where(eq(schema.canvasObjects.canvasId, canvasId));
  const entityIds = objects.map((o) => o.entityId).filter((x): x is string => !!x);
  const entities = entityIds.length ? await db.select().from(schema.entities).where(inArray(schema.entities.id, entityIds)) : [];
  return { doc, objects, entities };
}

export type ObjectPatch = Partial<Pick<CanvasObject, "x" | "y" | "w" | "h" | "rotation" | "zIndex" | "parentId" | "props">> & { id: string };

/** Batched canvas mutation: creates, patches, deletes and camera in one transaction-ish call. */
export async function applyCanvasBatch(
  workspaceId: string,
  canvasId: string,
  batch: { creates?: Omit<CanvasObject, "createdAt" | "updatedAt">[]; patches?: ObjectPatch[]; deletes?: string[]; camera?: { x: number; y: number; z: number } },
): Promise<{ ok: true }> {
  const db = await getDb();
  const [doc] = await db.select().from(schema.canvasDocuments).where(and(eq(schema.canvasDocuments.id, canvasId), eq(schema.canvasDocuments.workspaceId, workspaceId))).limit(1);
  if (!doc) throw new Error("Canvas not found");
  if (batch.creates?.length) {
    await db.insert(schema.canvasObjects).values(batch.creates.map((c) => ({ ...c, canvasId }))).onConflictDoNothing();
    const placed = batch.creates.filter((c) => c.entityId).map((c) => ({ id: newId("sig"), workspaceId, entityId: c.entityId!, kind: "placed" as const, weight: 0.5 }));
    if (placed.length) await db.insert(schema.tasteSignals).values(placed);
  }
  for (const p of batch.patches ?? []) {
    const { id, ...rest } = p;
    await db.update(schema.canvasObjects).set({ ...rest, updatedAt: new Date() }).where(and(eq(schema.canvasObjects.id, id), eq(schema.canvasObjects.canvasId, canvasId)));
  }
  if (batch.deletes?.length) await db.delete(schema.canvasObjects).where(and(inArray(schema.canvasObjects.id, batch.deletes), eq(schema.canvasObjects.canvasId, canvasId)));
  if (batch.camera) await db.update(schema.canvasDocuments).set({ camera: batch.camera, updatedAt: new Date() }).where(eq(schema.canvasDocuments.id, canvasId));
  return { ok: true };
}

/** Rule-based relation candidates for the workspace; persisted as `proposed` interpretation/world rows. */
export async function proposeRelations(workspaceId: string): Promise<{ proposed: number; candidates: ReturnType<typeof ruleCandidates> }> {
  const db = await getDb();
  const entities = await listEntities(workspaceId, { limit: 400, includeFactNodes: true });
  const world = await listRelations(workspaceId);
  const cands = ruleCandidates(entities.filter((e) => e.privacy !== "excluded_from_ai"), world.filter((r) => r.layer === "world"));
  const canvases = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, workspaceId));
  for (const c of canvases) {
    const objs = await db.select().from(schema.canvasObjects).where(eq(schema.canvasObjects.canvasId, c.id));
    cands.push(...proximityCandidates(objs));
  }
  // Embedding similarity (only when an embedding provider has produced vectors; labeled provider "embeddings")
  const sim = await similarityCandidates(workspaceId).catch(() => [] as RelationCandidate[]);
  cands.push(...sim);
  // Skip candidates that already exist in either direction, then insert in chunks (one row at a time took > 5 s
  // once an archive had a few thousand relations).
  const existingRows = await db
    .select({ f: schema.relations.fromEntityId, t: schema.relations.toEntityId, p: schema.relations.predicate })
    .from(schema.relations)
    .where(eq(schema.relations.workspaceId, workspaceId));
  const existing = new Set(existingRows.flatMap((r) => [`${r.f}|${r.t}|${r.p}`, `${r.t}|${r.f}|${r.p}`]));
  const fresh = cands.filter((c) => {
    const k = `${c.fromEntityId}|${c.toEntityId}|${c.predicate}`;
    if (existing.has(k)) return false;
    existing.add(k);
    existing.add(`${c.toEntityId}|${c.fromEntityId}|${c.predicate}`);
    return true;
  });
  let proposed = 0;
  for (let i = 0; i < fresh.length; i += 200) {
    const rows = fresh.slice(i, i + 200).map((c) => ({
      id: newId("rel"),
      workspaceId,
      fromEntityId: c.fromEntityId,
      toEntityId: c.toEntityId,
      predicate: c.predicate,
      layer: c.layer,
      sourceKind: c.layer === "personal" ? ("user" as const) : c.predicate === "semantically_similar" ? ("ai" as const) : ("rules" as const),
      provider: c.predicate === "semantically_similar" ? "embeddings" : "rules",
      confidence: c.confidence,
      evidence: c.evidence as unknown as Record<string, unknown>,
      status: c.layer === "personal" ? ("accepted" as const) : ("proposed" as const),
    }));
    const res = await db.insert(schema.relations).values(rows).onConflictDoNothing().returning({ id: schema.relations.id });
    proposed += res.length;
  }
  return { proposed, candidates: cands };
}

export async function dashboardStats(workspaceId: string) {
  const db = await getDb();
  const kinds = await db
    .select({ kind: schema.entities.kind, n: sql<number>`count(*)::int` })
    .from(schema.entities)
    .where(and(eq(schema.entities.workspaceId, workspaceId), isNull(schema.entities.deletedAt), sql`coalesce((${schema.entities.attributes}->>'isFactNode')::boolean, false) = false`))
    .groupBy(schema.entities.kind);
  const layers = await db
    .select({ layer: schema.relations.layer, status: schema.relations.status, n: sql<number>`count(*)::int` })
    .from(schema.relations)
    .where(eq(schema.relations.workspaceId, workspaceId))
    .groupBy(schema.relations.layer, schema.relations.status);
  const hyp = await db.select().from(schema.hypotheses).where(eq(schema.hypotheses.workspaceId, workspaceId)).orderBy(desc(schema.hypotheses.updatedAt)).limit(10);
  const recent = await listEntities(workspaceId, { limit: 12 });
  const experiences = await db.select().from(schema.experiences).where(eq(schema.experiences.workspaceId, workspaceId)).orderBy(desc(schema.experiences.happenedAt)).limit(8);
  const topTags = await db.execute(sql`
    SELECT t AS tag, count(*)::int AS n FROM cultural_entity, jsonb_array_elements_text(tags) AS t
    WHERE workspace_id = ${workspaceId} AND deleted_at IS NULL GROUP BY t ORDER BY n DESC LIMIT 14`);
  const weekly = await db.execute(sql`
    SELECT to_char(date_trunc('week', ${KEPT_AT}), 'YYYY-MM-DD') AS week, count(*)::int AS n
    FROM cultural_entity WHERE workspace_id = ${workspaceId} AND deleted_at IS NULL AND coalesce((attributes->>'isFactNode')::boolean,false) = false
    GROUP BY 1 ORDER BY 1 DESC LIMIT 12`);
  // the years the person kept things in, by the day they kept them
  const yearly = await db.execute(sql`
    SELECT extract(year FROM ${KEPT_AT})::int AS year, count(*)::int AS n
    FROM cultural_entity WHERE workspace_id = ${workspaceId} AND deleted_at IS NULL AND coalesce((attributes->>'isFactNode')::boolean,false) = false
    GROUP BY 1 ORDER BY 1`);
  return {
    kinds,
    layers,
    hypotheses: hyp,
    recent,
    experiences,
    topTags: rawRows<{ tag: string; n: number }>(topTags),
    weekly: rawRows<{ week: string; n: number }>(weekly).reverse(),
    yearly: rawRows<{ year: number; n: number }>(yearly),
  };
}

export function publicUrlFor(key: string | null | undefined): string | null {
  return key ? getStorage().publicUrl(key) : null;
}
