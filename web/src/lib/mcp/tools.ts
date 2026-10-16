/**
 * Database-backed MCP tools. Everything is read-only, scoped to one workspace, and entities with
 * privacy = "excluded_from_ai" are removed from every answer (including as relation endpoints and as experiences).
 */
import "server-only";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity, Relation } from "@/lib/db/schema";
import { listEntities, listRelations } from "@/lib/services/workspace";
import { predicateLabel } from "@/lib/ontology/predicates";
import type { ToolHandlers, ToolResultItem } from "./server";

const MAKER_PREDICATES = new Set(["created_by", "directed_by", "written_by", "composed_by", "performed_by", "designed_by", "manufactured_by", "cast_member"]);

function visible(e: Entity): boolean {
  return e.privacy !== "excluded_from_ai" && !e.deletedAt;
}

function excerpt(e: Entity): string | null {
  const text = e.description ?? (e.attributes.text as string | undefined) ?? null;
  return text ? text.replace(/\s+/g, " ").slice(0, 240) : null;
}

export function entityItem(e: Entity): ToolResultItem {
  return { id: e.id, kind: e.kind, title: e.title, subtitle: e.subtitle, year: e.year, tags: e.tags, excerpt: excerpt(e), provider: (e.attributes.enrichedBy as string | undefined) ?? null, createdAt: e.createdAt.toISOString() };
}

function relationItem(r: Relation, titles: Map<string, string>) {
  return { id: r.id, from: { id: r.fromEntityId, title: titles.get(r.fromEntityId) ?? null }, to: { id: r.toEntityId, title: titles.get(r.toEntityId) ?? null }, predicate: r.predicate, label: predicateLabel(r.predicate), layer: r.layer, sourceKind: r.sourceKind, provider: r.provider, status: r.status, confidence: r.confidence, evidence: r.evidence, createdAt: r.createdAt.toISOString() };
}

export function dbTools(workspaceId: string): ToolHandlers {
  return {
    async searchMyArchive({ query, kind, limit }) {
      const rows = await listEntities(workspaceId, { q: query, kind, limit: limit * 2 });
      return rows.filter(visible).slice(0, limit).map(entityItem);
    },

    async getMyTasteContext({ limit }) {
      const all = (await listEntities(workspaceId, { limit: 1000, includeFactNodes: true })).filter(visible);
      const own = all.filter((e) => !(e.attributes.isFactNode as boolean | undefined));
      const byId = new Map(all.map((e) => [e.id, e]));
      const count = <T,>(items: T[]) => {
        const m = new Map<T, number>();
        for (const it of items) m.set(it, (m.get(it) ?? 0) + 1);
        return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
      };
      const kinds = count(own.map((e) => e.kind)).map(([kind, n]) => ({ kind, count: n }));
      const tags = count(own.flatMap((e) => e.tags.filter((t) => !/^#[0-9a-f]{6}$/i.test(t)))).map(([tag, n]) => ({ tag, count: n }));
      const relations = (await listRelations(workspaceId)).filter((r) => r.status === "accepted" && byId.has(r.fromEntityId) && byId.has(r.toEntityId));
      const makerHits = relations.filter((r) => MAKER_PREDICATES.has(r.predicate)).map((r) => r.toEntityId);
      const makers = count(makerHits).map(([id, n]) => ({ id, title: byId.get(id)!.title, kind: byId.get(id)!.kind, count: n }));
      const genres = count(relations.filter((r) => r.predicate === "has_genre").map((r) => byId.get(r.toEntityId)!.title)).map(([title, n]) => ({ genre: title, count: n }));
      const years = own.map((e) => e.year).filter((y): y is number => !!y);
      const decades = count(years.map((y) => `${Math.floor(y / 10) * 10}s`)).map(([decade, n]) => ({ decade, count: n }));
      const recent = own.slice(0, Math.min(limit, 20)).map(entityItem);
      return { entityCount: own.length, kinds, tags, makers, genres, decades, acceptedRelations: relations.length, recent };
    },

    async explainCulturalConnection({ entityIdA, entityIdB }) {
      const db = await getDb();
      const pair = await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, workspaceId), inArray(schema.entities.id, [entityIdA, entityIdB])));
      const a = pair.find((e) => e.id === entityIdA);
      const b = pair.find((e) => e.id === entityIdB);
      if (!a || !b || !visible(a) || !visible(b)) throw new Error("One or both entities are not available");
      const rels = (await listRelations(workspaceId, [entityIdA, entityIdB])).filter((r) => r.status !== "rejected");
      const direct = rels.filter((r) => (r.fromEntityId === a.id && r.toEntityId === b.id) || (r.fromEntityId === b.id && r.toEntityId === a.id));
      const neighboursOf = (id: string) => new Map(rels.filter((r) => r.fromEntityId === id || r.toEntityId === id).map((r) => [r.fromEntityId === id ? r.toEntityId : r.fromEntityId, r]));
      const na = neighboursOf(a.id);
      const nb = neighboursOf(b.id);
      const sharedIds = [...na.keys()].filter((id) => nb.has(id) && id !== a.id && id !== b.id);
      const ids = [...new Set([...direct.flatMap((r) => [r.fromEntityId, r.toEntityId]), ...sharedIds, a.id, b.id])];
      const ents = ids.length ? await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, workspaceId), inArray(schema.entities.id, ids), isNull(schema.entities.deletedAt), ne(schema.entities.privacy, "excluded_from_ai"))) : [];
      const titles = new Map(ents.map((e) => [e.id, e.title]));
      const shared = sharedIds.filter((id) => titles.has(id)).map((id) => ({ via: { id, title: titles.get(id)!, kind: ents.find((e) => e.id === id)!.kind }, fromA: relationItem(na.get(id)!, titles), fromB: relationItem(nb.get(id)!, titles) }));
      return { a: entityItem(a), b: entityItem(b), direct: direct.map((r) => relationItem(r, titles)), shared, relationCount: direct.length + shared.length };
    },

    async getMyExperiences({ limit }) {
      const db = await getDb();
      const rows = await db
        .select({ exp: schema.experiences, entity: schema.entities })
        .from(schema.experiences)
        .leftJoin(schema.entities, eq(schema.entities.id, schema.experiences.entityId))
        .where(and(eq(schema.experiences.workspaceId, workspaceId), sql`(${schema.entities.privacy} IS NULL OR ${schema.entities.privacy} <> 'excluded_from_ai')`))
        .orderBy(desc(schema.experiences.happenedAt))
        .limit(limit);
      return rows.map(({ exp, entity }) => ({ id: exp.id, note: exp.note, reaction: exp.reaction, happenedAt: exp.happenedAt.toISOString(), entity: entity ? { id: entity.id, kind: entity.kind, title: entity.title } : null }));
    },
  };
}
