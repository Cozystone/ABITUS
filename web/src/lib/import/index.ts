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
import type { ImportJob } from "@/lib/db/schema";
import type { EntityCandidate } from "@/lib/providers/types";
import { saveCandidate } from "@/lib/capture";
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
      if (source === "youtube-history") return n.endsWith(".json") && (n.includes("watch-history") || n.includes("시청 기록") || n.includes("시청기록"));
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

// ---------- enrichment lives in @/lib/enrich (shared with capture and the cron) ----------
export { enrichPending, similarity, type EnrichOutcome } from "@/lib/enrich";
