/**
 * Library sync for a connected account: fetch through the adapter, drop items already seen in an earlier sync
 * (snapshot of external ids kept in meta), hand the rest to the import pipeline as one job and record the summary.
 */
import "server-only";
import { createImportJobFromCandidates } from "@/lib/import/from-candidates";
import { stripItems } from "@/lib/import";
import type { ImportJob } from "@/lib/db/schema";
import { getValidTokens, patchMeta, setStatus, type SyncSummary } from "./accounts";
import { getProvider } from "./registry";

const SNAPSHOT_MAX = 20_000;

export interface SyncResult {
  provider: string;
  job: Omit<ImportJob, "items"> | null;
  jobId: string | null;
  fetched: number;
  new: number;
  alreadySynced: number;
  stats: Record<string, number | string>;
}

export async function runSync(workspaceId: string, providerId: string): Promise<SyncResult> {
  const adapter = getProvider(providerId);
  if (!adapter) throw new Error("Unknown provider");
  const { account, tokens } = await getValidTokens(workspaceId, providerId);
  const meta = account.meta as { cursor?: string; snapshot?: string[] };
  let result;
  try {
    result = await adapter.fetchLibrary(tokens, meta.cursor);
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await setStatus(account.id, /\b401\b/.test(msg) ? "expired" : "error", msg);
    throw new Error(`${adapter.label}: ${msg}`);
  }
  const seen = new Set(meta.snapshot ?? []);
  const key = adapter.externalIdKey;
  const fresh = result.candidates.filter((c) => {
    const id = c.externalIds[key];
    return !id || !seen.has(id);
  });
  const alreadySynced = result.candidates.length - fresh.length;
  const job = await createImportJobFromCandidates(workspaceId, {
    source: providerId,
    fileName: `${adapter.label} sync ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    candidates: fresh,
    externalIdKey: key,
    notes: alreadySynced ? [`${alreadySynced} items were already synced earlier.`] : [],
  });
  for (const c of result.candidates) {
    const id = c.externalIds[key];
    if (id) seen.add(id);
  }
  const snapshot = [...seen].slice(-SNAPSHOT_MAX);
  const summary: SyncSummary = { at: new Date().toISOString(), jobId: job.id, fetched: result.candidates.length, new: job.total, duplicates: job.duplicates + alreadySynced, stats: result.stats };
  await patchMeta(account.id, { cursor: result.nextCursor ?? meta.cursor ?? null, snapshot, lastSync: summary }, { lastSyncAt: new Date(), lastError: null, status: "connected" });
  return { provider: providerId, job: stripItems(job), jobId: job.id, fetched: result.candidates.length, new: job.total, alreadySynced, stats: result.stats };
}
