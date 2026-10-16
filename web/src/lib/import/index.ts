/**
 * Import jobs (Engine A, user-export files). A job parses one uploaded file (or ZIP) into candidates, stores them on
 * the job row, answers immediately, and then processes items in resumable slices: deduplicate → save (with provenance
 * "import:<source>") → mark catalogue kinds "enrichment: pending". Enrichment runs separately in small batches through
 * the existing providers (MusicBrainz, TMDB/Wikidata, OpenGraph) and only merges a match when the titles agree.
 */
import "server-only";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import { and, desc, eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import type { Entity, ImportJob } from "@/lib/db/schema";
import type { EntityCandidate } from "@/lib/providers/types";
import { saveCandidate, materializeWorldFacts } from "@/lib/capture";
import { fetchUrlMeta, urlMetaToCandidate, searchMusic, searchWikidata, searchFilms, tmdbEnabled } from "@/lib/providers";
import { cacheCover } from "@/lib/media/cover-cache";
import { parseImport, IMPORT_SOURCES, type ImportSource, type ParseResult } from "./parsers";

export const MAX_IMPORT_ITEMS = 2000;
export const MAX_IMPORT_BYTES = 40 * 1024 * 1024;
const SLICE_BUDGET_MS = 45_000;
const CATALOGUE_KINDS = new Set(["film", "music", "album", "artist", "url"]);

export function isImportSource(s: string): s is ImportSource {
  return (IMPORT_SOURCES as string[]).includes(s);
}

/** Pick the files that matter for a source out of an upload (single file or ZIP). */
export function extractImportFiles(source: ImportSource, fileName: string, buf: Buffer): { name: string; text: string }[] {
  const isZip = buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  if (!isZip) return [{ name: fileName, text: buf.toString("utf8") }];
  const entries = unzipSync(new Uint8Array(buf), {
    filter: (f) => {
      const n = f.name.toLowerCase();
      if (n.includes("__macosx") || n.endsWith("/")) return false;
      if (source === "bookmarks") return n.endsWith(".html") || n.endsWith(".htm");
      if (source === "letterboxd") return n.endsWith(".csv") && !n.includes("/lists/") && !n.includes("comments");
      if (source === "spotify") return n.endsWith(".json") && (n.includes("yourlibrary") || n.includes("playlist"));
      return n.endsWith(".txt") || n.endsWith(".csv");
    },
  });
  return Object.entries(entries)
    .map(([name, data]) => ({ name, text: Buffer.from(data).toString("utf8") }))
    .filter((f) => f.text.length);
}

function parseAll(source: ImportSource, files: { name: string; text: string }[]): ParseResult {
  const out: ParseResult = { source, candidates: [], skipped: 0, notes: [] };
  const seen = new Set<string>();
  for (const f of files) {
    const r = parseImport(source, f.text, f.name);
    out.skipped += r.skipped;
    out.notes.push(...r.notes);
    for (const c of r.candidates) {
      const key = dedupeKey(c);
      if (seen.has(key)) {
        out.skipped++;
        continue;
      }
      seen.add(key);
      out.candidates.push(c);
    }
  }
  return out;
}

function dedupeKey(c: EntityCandidate): string {
  const ext = c.externalIds.spotify ?? c.externalIds.letterboxd ?? c.externalIds.url;
  return ext ? `ext|${ext}` : `${c.kind}|${c.title.toLowerCase().replace(/\s+/g, " ").trim()}|${c.year ?? ""}`;
}

/** Parse the upload, store the job and start the first processing slice after the response. */
export async function createImportJob(workspaceId: string, input: { source: ImportSource; fileName: string; buf: Buffer }): Promise<ImportJob> {
  if (input.buf.length > MAX_IMPORT_BYTES) throw new Error("File too large (max 40 MB)");
  const files = extractImportFiles(input.source, input.fileName, input.buf);
  const parsed = parseAll(input.source, files);
  if (!files.length) parsed.notes.push("No usable files found in the archive for this source.");
  const items = parsed.candidates.slice(0, MAX_IMPORT_ITEMS);
  if (parsed.candidates.length > MAX_IMPORT_ITEMS) parsed.notes.push(`Only the first ${MAX_IMPORT_ITEMS} of ${parsed.candidates.length} items are imported in one job.`);
  const db = await getDb();
  const [job] = await db
    .insert(schema.importJobs)
    .values({
      id: newId("imp"),
      workspaceId,
      source: input.source,
      fileName: input.fileName,
      sha256: createHash("sha256").update(input.buf).digest("hex"),
      status: items.length ? "queued" : "done",
      total: items.length,
      skipped: parsed.skipped,
      items,
      notes: parsed.notes,
      finishedAt: items.length ? null : new Date(),
    })
    .returning();
  if (items.length) scheduleSlice(job.id);
  return job;
}

const active = new Set<string>();

/** Run a slice after the current response (or detached when there is no request scope). Safe to call repeatedly. */
export function scheduleSlice(jobId: string) {
  if (active.has(jobId)) return;
  const run = () => runImportSlice(jobId).catch((e) => console.warn("import slice failed:", (e as Error).message));
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Process items from `processed` onwards within a time budget; leaves the job "running" when more remains. */
export async function runImportSlice(jobId: string, budgetMs = SLICE_BUDGET_MS): Promise<ImportJob | null> {
  if (active.has(jobId)) return null;
  active.add(jobId);
  const db = await getDb();
  try {
    const [job] = await db.select().from(schema.importJobs).where(eq(schema.importJobs.id, jobId)).limit(1);
    if (!job || job.status === "done" || job.status === "failed") return job ?? null;
    const items = job.items as EntityCandidate[];
    let { processed, created, duplicates, failed } = job;
    const errors = [...job.errors];
    await db.update(schema.importJobs).set({ status: "running", updatedAt: new Date() }).where(eq(schema.importJobs.id, jobId));
    const t0 = Date.now();
    const flush = async (final: boolean) => {
      await db
        .update(schema.importJobs)
        .set({ processed, created, duplicates, failed, errors: errors.slice(-50), status: final ? "done" : "running", finishedAt: final ? new Date() : null, updatedAt: new Date() })
        .where(eq(schema.importJobs.id, jobId));
    };
    while (processed < items.length) {
      const cand = items[processed];
      try {
        const r = await importOne(job.workspaceId, cand, jobId);
        if (r === "duplicate") duplicates++;
        else created++;
      } catch (e) {
        failed++;
        errors.push(`${cand.title}: ${(e as Error).message.slice(0, 160)}`);
      }
      processed++;
      if (processed % 10 === 0) await flush(false);
      if (Date.now() - t0 > budgetMs) break;
    }
    await flush(processed >= items.length);
    const [updated] = await db.select().from(schema.importJobs).where(eq(schema.importJobs.id, jobId)).limit(1);
    return updated;
  } finally {
    active.delete(jobId);
  }
}

/** Deduplicate against the workspace, then save with import provenance. */
async function importOne(workspaceId: string, cand: EntityCandidate, jobId: string): Promise<"created" | "duplicate"> {
  const db = await getDb();
  const ext = Object.entries(cand.externalIds).find(([k]) => ["spotify", "letterboxd", "url", "tmdb", "imdb"].includes(k));
  let existing: { id: string }[] = [];
  if (ext) {
    existing = await db
      .select({ id: schema.entities.id })
      .from(schema.entities)
      .where(and(eq(schema.entities.workspaceId, workspaceId), sql`${schema.entities.externalIds} @> ${JSON.stringify({ [ext[0]]: ext[1] })}::jsonb`))
      .limit(1);
  }
  if (!existing.length) {
    const conds = [eq(schema.entities.workspaceId, workspaceId), eq(schema.entities.kind, cand.kind), sql`lower(${schema.entities.title}) = ${cand.title.toLowerCase()}`];
    if (cand.year) conds.push(eq(schema.entities.year, cand.year));
    existing = await db.select({ id: schema.entities.id }).from(schema.entities).where(and(...conds)).limit(1);
  }
  if (existing.length) return "duplicate";
  const needsEnrichment = CATALOGUE_KINDS.has(cand.kind) && !cand.coverUrl;
  await saveCandidate(workspaceId, { ...cand, attributes: { ...cand.attributes, importJobId: jobId, ...(needsEnrichment ? { enrichment: "pending" } : {}) } });
  return "created";
}

function stripItems(row: ImportJob): Omit<ImportJob, "items"> {
  const copy: Partial<ImportJob> = { ...row };
  delete copy.items;
  return copy as Omit<ImportJob, "items">;
}

export { stripItems };

export async function listImportJobs(workspaceId: string): Promise<Omit<ImportJob, "items">[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.importJobs).where(eq(schema.importJobs.workspaceId, workspaceId)).orderBy(desc(schema.importJobs.createdAt)).limit(50);
  return rows.map(stripItems);
}

export async function getImportJob(workspaceId: string, id: string): Promise<Omit<ImportJob, "items"> | null> {
  const db = await getDb();
  const [row] = await db.select().from(schema.importJobs).where(and(eq(schema.importJobs.id, id), eq(schema.importJobs.workspaceId, workspaceId))).limit(1);
  return row ? stripItems(row) : null;
}

// ---------- enrichment ----------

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

/** Enrich up to `limit` imported items marked pending; one provider call each, strict title agreement before merging. */
export async function enrichPending(workspaceId: string, limit = 10): Promise<{ remaining: number; results: EnrichOutcome[] }> {
  const db = await getDb();
  const pending = await db
    .select()
    .from(schema.entities)
    .where(and(eq(schema.entities.workspaceId, workspaceId), sql`${schema.entities.attributes}->>'enrichment' = 'pending'`))
    .orderBy(desc(schema.entities.createdAt))
    .limit(limit + 1);
  const batch = pending.slice(0, limit);
  const results: EnrichOutcome[] = [];
  for (const e of batch) results.push(await enrichOne(workspaceId, e));
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.entities)
    .where(and(eq(schema.entities.workspaceId, workspaceId), sql`${schema.entities.attributes}->>'enrichment' = 'pending'`));
  return { remaining: Number(n), results };
}

async function enrichOne(workspaceId: string, e: Entity): Promise<EnrichOutcome> {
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
        title: titleWasUrl && meta.title ? meta.title : e.title,
        description: e.description ?? meta.description ?? null,
        coverUrl: meta.coverUrl ?? null,
        attributes: { ...meta.attributes, enrichedBy: "opengraph" },
      });
      if (meta.coverUrl) void cacheCover({ ...e, coverUrl: meta.coverUrl, attributes: { ...attrs, ...meta.attributes } });
      return r;
    }
    const artist = (attrs.artist as string | null) ?? e.subtitle ?? "";
    let cands: EntityCandidate[] = [];
    let provider = "";
    if (e.kind === "music" || e.kind === "album" || e.kind === "artist") {
      provider = "musicbrainz";
      cands = await searchMusic(e.kind === "artist" ? e.title : `${e.title} ${artist}`.trim(), 5);
    } else if (e.kind === "film") {
      if (tmdbEnabled()) {
        provider = "tmdb";
        cands = await searchFilms(e.year ? `${e.title} ${e.year}` : e.title, 5);
      } else {
        provider = "wikidata";
        cands = await searchWikidata(e.year ? `${e.title} ${e.year} film` : `${e.title} film`, 6);
      }
    } else return mark("unmatched", {}, "kind not enriched");
    const sameKind = cands.filter((c) => c.kind === e.kind || (e.kind === "music" && c.kind === "album"));
    const best = sameKind
      .map((c) => ({ c, score: similarity(c.title, e.title) + (c.year && e.year ? (c.year === e.year ? 0.15 : Math.abs(c.year - e.year) <= 1 ? 0.05 : -0.2) : 0) + (artist && c.subtitle ? 0.3 * similarity(c.subtitle, artist) : 0) }))
      .sort((a, b) => b.score - a.score)[0];
    if (!best || similarity(best.c.title, e.title) < 0.8 || best.score < 0.85) return mark("unmatched", {}, `${provider}: no confident match (${cands.length} candidates)`);
    const c = best.c;
    const patch: Partial<Entity> = {
      year: e.year ?? c.year ?? null,
      subtitle: e.subtitle ?? c.subtitle ?? null,
      description: e.description ?? c.description ?? null,
      coverUrl: e.coverUrl ?? c.coverUrl ?? null,
      externalIds: { ...c.externalIds, ...e.externalIds },
      tags: Array.from(new Set([...(e.tags ?? []), ...(c.tags ?? [])])).slice(0, 12),
      attributes: { ...c.attributes, enrichedBy: c.provider, matchScore: Math.round(best.score * 100) / 100 },
    };
    const r = await mark("done", patch);
    if (c.worldFacts?.length) await materializeWorldFacts(workspaceId, { ...e, ...patch } as Entity, c.worldFacts, c.provider).catch(() => 0);
    if (!e.coverUrl && c.coverUrl) void cacheCover({ ...e, coverUrl: c.coverUrl, attributes: { ...attrs, ...patch.attributes } });
    return { ...r, provider: c.provider };
  } catch (err) {
    return mark("failed", {}, (err as Error).message.slice(0, 160));
  }
}
