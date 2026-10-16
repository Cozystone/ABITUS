/**
 * Universal Capture Engine (server). Input → Source + CulturalEntity (+ WORLD relations from provider facts).
 * Provider text is stored as metadata; nothing here is AI-generated.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { classifyInput } from "./classify";
import { fetchUrlMeta, urlMetaToCandidate, searchMusic, searchWikidata, searchFilms, tmdbEnabled } from "@/lib/providers";
import type { EntityCandidate, WorldFact } from "@/lib/providers";
import type { Entity, EntityKind, Source } from "@/lib/db/schema";
import { embedEntity } from "@/lib/ai/embeddings";
import { after } from "next/server";
import { cacheCover } from "@/lib/media/cover-cache";

export interface ResolveResult {
  input: ReturnType<typeof classifyInput>;
  candidates: EntityCandidate[];
  providersTried: string[];
  errors: string[];
}

/** Ask the right providers and return ranked candidates for the user to confirm. */
export async function resolveInput(raw: string, kindHint?: EntityKind | "any"): Promise<ResolveResult> {
  const input = classifyInput(raw, kindHint);
  const providersTried: string[] = [];
  const errors: string[] = [];
  const candidates: EntityCandidate[] = [];

  if (input.type === "url") {
    providersTried.push("opengraph");
    try {
      candidates.push(urlMetaToCandidate(await fetchUrlMeta(input.url)));
    } catch (e) {
      errors.push(`opengraph: ${(e as Error).message}`);
      candidates.push({ kind: "url", title: input.url, externalIds: { url: input.url }, attributes: { url: input.url }, provider: "manual", confidence: 0.3 });
    }
    return { input, candidates, providersTried, errors };
  }
  if (input.type === "quote") {
    candidates.push({ kind: "text", title: input.text.length > 80 ? input.text.slice(0, 77) + "…" : input.text, subtitle: input.author, attributes: { text: input.text, author: input.author ?? null, isQuote: true }, externalIds: {}, provider: "manual", confidence: 1 });
    return { input, candidates, providersTried, errors };
  }
  if (input.type === "text") {
    candidates.push({ kind: "note", title: input.text.split("\n")[0].slice(0, 80), description: input.text, attributes: { text: input.text }, externalIds: {}, provider: "manual", confidence: 1 });
    return { input, candidates, providersTried, errors };
  }

  const { query, hint } = input;
  const tasks: Promise<void>[] = [];
  const run = (name: string, fn: () => Promise<EntityCandidate[]>) => {
    providersTried.push(name);
    tasks.push(
      fn()
        .then((c) => {
          candidates.push(...c);
        })
        .catch((e) => {
          errors.push(`${name}: ${(e as Error).message}`);
        }),
    );
  };
  const wantsMusic = hint === "music" || hint === "album" || hint === "artist";
  const wantsFilm = hint === "film";
  if (wantsMusic || hint === "any") run("musicbrainz", () => searchMusic(query, hint === "any" ? 3 : 5));
  if ((wantsFilm || hint === "any") && tmdbEnabled()) run("tmdb", () => searchFilms(query, hint === "any" ? 3 : 5));
  const wantsWikidata: boolean = hint === "any" || !wantsMusic;
  if (wantsWikidata) run("wikidata", () => searchWikidata(query, 6));
  await Promise.all(tasks);

  // Rank: hinted kind first, then provider confidence; always offer a manual fallback.
  const kindBoost = (c: EntityCandidate) => (hint !== "any" && c.kind === hint ? 0.3 : 0);
  candidates.sort((a, b) => b.confidence + kindBoost(b) - (a.confidence + kindBoost(a)));
  candidates.push({ kind: hint === "any" ? "object" : hint, title: query, externalIds: {}, attributes: {}, provider: "manual", confidence: 0.2 });
  return { input, candidates: candidates.slice(0, 12), providersTried, errors };
}

/** Persist a confirmed candidate as Source + Entity and materialise WORLD facts as entities + relations. */
export async function saveCandidate(workspaceId: string, cand: EntityCandidate, opts: { rawInput?: string; canvasId?: string | null } = {}): Promise<{ entity: Entity; source: Source | null; worldRelations: number }> {
  const db = await getDb();
  let source: Source | null = null;
  if (cand.provider !== "manual" || cand.externalIds.url) {
    const srcId = newId("src");
    const url = cand.providerUrl ?? cand.externalIds.url ?? null;
    const [s] = await db
      .insert(schema.sources)
      .values({
        id: srcId,
        workspaceId,
        kind: cand.externalIds.url ? "url" : "api",
        url,
        provider: cand.provider,
        title: cand.title,
        oembed: (cand.attributes.oembed as Record<string, unknown> | null) ?? null,
        raw: { candidate: { ...cand, worldFacts: undefined } as unknown as Record<string, unknown>, rawInput: opts.rawInput ?? null },
      })
      .returning();
    source = s;
  }
  const entityId = newId("ent");
  const [entity] = await db
    .insert(schema.entities)
    .values({
      id: entityId,
      workspaceId,
      kind: cand.kind,
      title: cand.title,
      subtitle: cand.subtitle ?? null,
      description: cand.description ?? null,
      year: cand.year ?? null,
      externalIds: cand.externalIds,
      attributes: cand.attributes,
      tags: cand.tags ?? [],
      primarySourceId: source?.id ?? null,
      coverUrl: cand.coverUrl ?? null,
    })
    .returning();
  await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId, entityId, kind: "saved", weight: 1 });
  const worldRelations = await materializeWorldFacts(workspaceId, entity, cand.worldFacts ?? [], cand.provider);
  await embedEntity(entity).catch((e) => console.warn("embedding skipped:", (e as Error).message));
  scheduleCoverCache(entity);
  scheduleEnrichment(entity);
  return { entity, source, worldRelations };
}

/** Provisional saves (attributes.enrichment = "pending") are identified after the response; the cron and the client pick up leftovers. */
function scheduleEnrichment(entity: Entity) {
  if ((entity.attributes as { enrichment?: string }).enrichment !== "pending") return;
  const run = () => import("@/lib/enrich").then((m) => m.enrichEntity(entity.id)).then((r) => { if (r?.status === "failed") console.warn("enrichment failed:", r.detail); });
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Cache a remote cover after the response is sent (never delays a save; falls back to a detached promise outside a request). */
function scheduleCoverCache(entity: Entity) {
  if (!entity.coverUrl || entity.coverUrl.startsWith("/api/files/")) return;
  const run = () => cacheCover(entity).then((r) => { if (r.status === "failed") console.warn("cover cache failed:", r.error); });
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Find-or-create fact objects (people, genres, places…) and link them in the WORLD layer with provenance. */
export async function materializeWorldFacts(workspaceId: string, subject: Entity, facts: WorldFact[], provider: string): Promise<number> {
  const db = await getDb();
  let count = 0;
  for (const f of facts.slice(0, 12)) {
    const ext = f.objectExternalIds ?? {};
    let target: Entity | undefined;
    // match by external id first, then by (kind,title)
    const existing = await db
      .select()
      .from(schema.entities)
      .where(and(eq(schema.entities.workspaceId, workspaceId), eq(schema.entities.kind, f.objectKind), eq(schema.entities.title, f.objectTitle)))
      .limit(5);
    target = existing.find((e) => Object.entries(ext).some(([k, v]) => e.externalIds[k] === v)) ?? existing[0];
    if (!target) {
      const [created] = await db
        .insert(schema.entities)
        .values({ id: newId("ent"), workspaceId, kind: f.objectKind, title: f.objectTitle, externalIds: ext, attributes: { derivedFrom: provider, isFactNode: true }, tags: [] })
        .returning();
      target = created;
    }
    if (target.id === subject.id) continue;
    await db
      .insert(schema.relations)
      .values({
        id: newId("rel"),
        workspaceId,
        fromEntityId: subject.id,
        toEntityId: target.id,
        predicate: f.predicate,
        layer: "world",
        sourceKind: "provider",
        provider,
        confidence: 0.95,
        evidence: { provider, subjectExternalIds: subject.externalIds, objectExternalIds: ext },
        status: "accepted",
      })
      .onConflictDoNothing();
    count++;
  }
  return count;
}
