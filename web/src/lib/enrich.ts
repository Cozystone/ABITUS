/**
 * Background enrichment (M3): a persistent, resumable queue backed by the entity row itself —
 * `attributes.enrichment = "pending"` is the queue, nothing in memory. Work is pulled by (a) `after()` right after a
 * save, (b) the cron route /api/cron/enrich, (c) the client while it shows pending cards, (d) the Import page's
 * "Identify now". Each step is idempotent: an item is marked done / unmatched / failed exactly once per attempt and
 * failures are retried only on request. Nothing here assumes a serverless request outlives its response.
 */
import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity } from "@/lib/db/schema";
import type { EntityCandidate } from "@/lib/providers/types";
import { materializeWorldFacts, resolveInput } from "@/lib/capture";
import { fetchUrlMeta, urlMetaToCandidate, searchMusic, searchWikidata, searchFilms, tmdbEnabled } from "@/lib/providers";
import { cacheCover } from "@/lib/media/cover-cache";

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Dice coefficient on character bigrams; 1 = identical. */
export function similarity(a: string, b: string): number {
  const x = norm(a), y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const grams = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const ga = grams(x), gb = grams(y);
  let inter = 0;
  for (const [g, n] of ga) inter += Math.min(n, gb.get(g) ?? 0);
  return (2 * inter) / (Math.max(x.length - 1, 1) + Math.max(y.length - 1, 1));
}

export type EnrichOutcome = { id: string; title: string; status: "done" | "unmatched" | "failed"; provider?: string; detail?: string };

const PENDING = sql`${schema.entities.attributes}->>'enrichment' = 'pending'`;

/** Enrich up to `limit` pending items in one workspace. */
export async function enrichPending(workspaceId: string, limit = 10): Promise<{ remaining: number; results: EnrichOutcome[] }> {
  const db = await getDb();
  const load = () => db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, workspaceId), PENDING)).orderBy(desc(schema.entities.createdAt)).limit(limit);
  let batch = await load();
  if (!batch.length && (await promoteCoverless(workspaceId, limit)) > 0) batch = await load();
  const results: EnrichOutcome[] = [];
  for (const e of batch) results.push(await enrichOne(e));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.entities)
    .where(and(eq(schema.entities.workspaceId, workspaceId), PENDING));
  return { remaining: Number(n), results };
}

const CATALOGUE = ["film", "music", "album", "artist", "person", "place", "artwork"] as const;

/**
 * Promote catalogue items that never had a cover and were never identified to the pending queue (idempotent: once
 * processed they are done/unmatched and never promoted again). This is how older archives gain real media over time.
 */
export async function promoteCoverless(workspaceId: string | null, limit = 10): Promise<number> {
  const db = await getDb();
  const conds = [sql`${schema.entities.coverUrl} is null`, sql`${schema.entities.attributes}->>'enrichment' is null`, sql`coalesce(${schema.entities.attributes}->>'isFactNode','') <> 'true'`, inArray(schema.entities.kind, [...CATALOGUE])];
  if (workspaceId) conds.push(eq(schema.entities.workspaceId, workspaceId));
  const rows = await db.select({ id: schema.entities.id, attributes: schema.entities.attributes }).from(schema.entities).where(and(...conds)).orderBy(desc(schema.entities.createdAt)).limit(limit);
  for (const r of rows) await db.update(schema.entities).set({ attributes: { ...(r.attributes as Record<string, unknown>), enrichment: "pending" } }).where(eq(schema.entities.id, r.id));
  return rows.length;
}

/** Enrich pending items across all workspaces (cron). Oldest pending first so nobody starves. */
export async function enrichPendingAll(limit = 20): Promise<{ processed: number; results: EnrichOutcome[] }> {
  const db = await getDb();
  let batch = await db.select().from(schema.entities).where(PENDING).orderBy(schema.entities.updatedAt).limit(limit);
  if (!batch.length && (await promoteCoverless(null, limit)) > 0) batch = await db.select().from(schema.entities).where(PENDING).orderBy(schema.entities.updatedAt).limit(limit);
  const results: EnrichOutcome[] = [];
  for (const e of batch) results.push(await enrichOne(e));
  return { processed: results.length, results };
}

/** Enrich one entity by id (used right after a save). */
export async function enrichEntity(id: string): Promise<EnrichOutcome | null> {
  const db = await getDb();
  const [e] = await db.select().from(schema.entities).where(eq(schema.entities.id, id)).limit(1);
  if (!e || (e.attributes as { enrichment?: string }).enrichment !== "pending") return null;
  return enrichOne(e);
}

/** Pick the best candidate for an entity by title (and artist/year when known). */
function bestMatch(e: Pick<Entity, "title" | "year" | "subtitle" | "kind" | "attributes">, cands: EntityCandidate[], sameKind = true): { c: EntityCandidate; score: number } | null {
  const artist = ((e.attributes as { artist?: string | null }).artist ?? e.subtitle ?? "") as string;
  const pool = sameKind ? cands.filter((c) => c.kind === e.kind || (e.kind === "music" && c.kind === "album")) : cands;
  const best = pool
    .map((c) => ({ c, score: similarity(c.title, e.title) + (c.year && e.year ? (c.year === e.year ? 0.15 : Math.abs(c.year - e.year) <= 1 ? 0.05 : -0.2) : 0) + (artist && c.subtitle ? 0.3 * similarity(c.subtitle, artist) : 0) }))
    .sort((a, b) => b.score - a.score)[0];
  if (!best || similarity(best.c.title, e.title) < 0.8 || best.score < 0.85) return null;
  return best;
}

export async function enrichOne(e: Entity): Promise<EnrichOutcome> {
  const db = await getDb();
  const attrs = { ...(e.attributes as Record<string, unknown>) };
  const mark = async (status: "done" | "unmatched" | "failed", patch: Partial<Entity> = {}, detail?: string) => {
    await db
      .update(schema.entities)
      .set({ ...patch, attributes: { ...attrs, ...(patch.attributes ?? {}), enrichment: status, ...(detail ? { enrichmentNote: detail } : {}) }, updatedAt: new Date() })
      .where(eq(schema.entities.id, e.id));
    return { id: e.id, title: e.title, status, provider: (patch.attributes as Record<string, unknown> | undefined)?.enrichedBy as string | undefined, detail } as EnrichOutcome;
  };
  try {
    if (e.kind === "url") {
      const url = (attrs.url as string) ?? e.externalIds.url;
      if (!url) return mark("unmatched", {}, "no url");
      const meta = urlMetaToCandidate(await fetchUrlMeta(url));
      const titleWasUrl = e.title === url || /^https?:\/\//i.test(e.title);
      const r = await mark("done", {
        kind: meta.kind === "video" || meta.kind === "image" ? meta.kind : e.kind,
        title: titleWasUrl && meta.title ? meta.title : e.title,
        subtitle: e.subtitle ?? meta.subtitle ?? null,
        description: e.description ?? meta.description ?? null,
        coverUrl: meta.coverUrl ?? null,
        attributes: { ...meta.attributes, enrichedBy: "opengraph" },
      });
      if (meta.coverUrl) void cacheCover({ ...e, coverUrl: meta.coverUrl, attributes: { ...attrs, ...meta.attributes } });
      return r;
    }
    // a provisional save ("kept as typed" before the catalogue answered): resolve the raw input across all providers
    const raw = attrs.rawInput as string | undefined;
    let cands: EntityCandidate[] = [];
    let provider = "";
    let sameKind = true;
    if (raw && (e.kind === "object" || e.kind === "note")) {
      provider = "resolve";
      sameKind = false;
      cands = (await resolveInput(raw, "any")).candidates.filter((c) => c.provider !== "manual");
    } else if (e.kind === "music" || e.kind === "album" || e.kind === "artist") {
      provider = "musicbrainz";
      const artist = ((attrs.artist as string | null) ?? e.subtitle ?? "") as string;
      cands = await searchMusic(e.kind === "artist" ? e.title : `${e.title} ${artist}`.trim(), 8);
    } else if (e.kind === "film") {
      if (tmdbEnabled()) {
        provider = "tmdb";
        cands = await searchFilms(e.year ? `${e.title} ${e.year}` : e.title, 5);
      } else {
        provider = "wikidata";
        cands = await searchWikidata(e.year ? `${e.title} ${e.year} film` : `${e.title} film`, 6);
      }
    } else if (e.kind === "place" || e.kind === "person" || e.kind === "artwork" || e.kind === "brand") {
      provider = "wikidata";
      cands = await searchWikidata(e.title, 6);
    } else return mark("unmatched", {}, "kind not enriched");
    let best = bestMatch(e, cands, sameKind);
    // catalogues rank a combined "title artist" query unevenly; ask again with the title alone before giving up
    if (!best && provider === "musicbrainz" && e.kind !== "artist") {
      const again = await searchMusic(e.title, 10);
      cands = [...cands, ...again];
      best = bestMatch(e, cands, sameKind);
    }
    if (!best) return mark("unmatched", {}, `${provider}: no confident match (${cands.length} candidates)`);
    const c = best.c;
    const patch: Partial<Entity> = {
      kind: sameKind ? e.kind : c.kind,
      title: sameKind ? e.title : c.title,
      year: e.year ?? c.year ?? null,
      subtitle: e.subtitle ?? c.subtitle ?? null,
      description: e.description ?? c.description ?? null,
      coverUrl: e.coverUrl ?? c.coverUrl ?? null,
      externalIds: { ...c.externalIds, ...e.externalIds },
      tags: Array.from(new Set([...(e.tags ?? []), ...(c.tags ?? [])])).slice(0, 12),
      attributes: { ...c.attributes, enrichedBy: c.provider, matchScore: Math.round(best.score * 100) / 100 },
    };
    const r = await mark("done", patch);
    if (c.worldFacts?.length) await materializeWorldFacts(e.workspaceId, { ...e, ...patch } as Entity, c.worldFacts, c.provider).catch(() => 0);
    if (!e.coverUrl && c.coverUrl) void cacheCover({ ...e, coverUrl: c.coverUrl, attributes: { ...attrs, ...patch.attributes } });
    return { ...r, provider: c.provider };
  } catch (err) {
    return mark("failed", {}, (err as Error).message.slice(0, 160));
  }
}
