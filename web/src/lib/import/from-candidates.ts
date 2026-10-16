/**
 * Programmatic entry into the import pipeline: an already-normalised EntityCandidate[] (from a connected account
 * sync) becomes an import job that is processed by the same resumable slices as file imports. Items whose provider
 * external id already exists in the workspace are counted as duplicates up front, so a job for an unchanged library
 * finishes with created = 0 without touching the entity table again.
 */
import "server-only";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import type { ImportJob } from "@/lib/db/schema";
import type { EntityCandidate } from "@/lib/providers/types";
import { scheduleSlice, MAX_IMPORT_ITEMS } from "@/lib/import";

export interface CandidateImportInput {
  /** Stored as the job's source (e.g. the provider id). */
  source: string;
  /** Human label shown in the import list (file imports show the file name). */
  fileName: string;
  candidates: EntityCandidate[];
  notes?: string[];
  skipped?: number;
  /** externalIds key that identifies this provider's items; used for the up-front duplicate check. */
  externalIdKey?: string;
}

/** Ids already present in the workspace for the given externalIds key. */
export async function existingExternalIds(workspaceId: string, key: string): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db
    .select({ ext: schema.entities.externalIds })
    .from(schema.entities)
    .where(and(eq(schema.entities.workspaceId, workspaceId), sql`jsonb_exists(${schema.entities.externalIds}, ${key})`));
  return new Set(rows.map((r) => r.ext[key]).filter((v): v is string => typeof v === "string"));
}

export async function createImportJobFromCandidates(workspaceId: string, input: CandidateImportInput): Promise<ImportJob> {
  const notes = [...(input.notes ?? [])];
  let candidates = input.candidates;
  let duplicates = 0;
  if (input.externalIdKey) {
    const known = await existingExternalIds(workspaceId, input.externalIdKey);
    const fresh: EntityCandidate[] = [];
    for (const c of candidates) {
      const id = c.externalIds[input.externalIdKey];
      if (id && known.has(id)) duplicates++;
      else fresh.push(c);
    }
    candidates = fresh;
  }
  const items = candidates.slice(0, MAX_IMPORT_ITEMS);
  if (candidates.length > MAX_IMPORT_ITEMS) notes.push(`Only the first ${MAX_IMPORT_ITEMS} of ${candidates.length} items are imported in one job.`);
  const digest = createHash("sha256")
    .update(items.map((c) => `${c.kind}|${Object.values(c.externalIds).join(",")}|${c.title}`).join("\n"))
    .digest("hex");
  const db = await getDb();
  const [job] = await db
    .insert(schema.importJobs)
    .values({
      id: newId("imp"),
      workspaceId,
      source: input.source,
      fileName: input.fileName,
      sha256: digest,
      status: items.length ? "queued" : "done",
      total: items.length,
      duplicates,
      skipped: input.skipped ?? 0,
      items,
      notes,
      finishedAt: items.length ? null : new Date(),
    })
    .returning();
  if (items.length) scheduleSlice(job.id);
  return job;
}
