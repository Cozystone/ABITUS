/**
 * Library sync for a connected account: fetch through the adapter, drop items already seen in an earlier sync
 * (snapshot of external ids kept in meta), hand the rest to the import pipeline as one job and record the summary.
 */
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { EntityCandidate } from "@/lib/providers/types";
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

const REFRESHED = ["liked", "playlists", "playlist", "playlistId", "addedAt", "categoryId", "topics", "detail"];

/**
 * Bring rows from an earlier sync up to date when the adapter learned to say more about them (attributes.detail is
 * the adapter's shape version): what the thing is, its topics, whether it was liked, which lists it is on, the day
 * it was first kept. Only fields the provider owns are touched; a kind the person changed by hand is left alone.
 */
async function refreshExisting(workspaceId: string, key: string, candidates: EntityCandidate[]): Promise<number> {
  const fresh = new Map(candidates.filter((c) => c.attributes.detail !== undefined && c.externalIds[key]).map((c) => [c.externalIds[key], c]));
  if (!fresh.size) return 0;
  const db = await getDb();
  const rows = await db
    .select({ id: schema.entities.id, kind: schema.entities.kind, tags: schema.entities.tags, attributes: schema.entities.attributes, ext: schema.entities.externalIds })
    .from(schema.entities)
    .where(and(eq(schema.entities.workspaceId, workspaceId), sql`jsonb_exists(${schema.entities.externalIds}, ${key})`));
  let n = 0;
  for (const row of rows) {
    const c = fresh.get(row.ext[key]);
    if (!c || row.attributes.detail === c.attributes.detail) continue;
    const attributes = { ...row.attributes };
    for (const f of REFRESHED) if (c.attributes[f] !== undefined) attributes[f] = c.attributes[f];
    // tags the provider gave before are replaced by what it gives now; tags the person added stay
    const lists = new Set([row.attributes.playlist, "Liked videos", ...((row.attributes.playlists as string[] | undefined) ?? []), ...((row.attributes.topics as string[] | undefined) ?? [])]);
    const own = (row.tags ?? []).filter((t) => !lists.has(t));
    const tags = [...new Set([...own, ...(c.tags ?? [])])];
    const kind = row.kind === "video" ? c.kind : row.kind;
    await db.update(schema.entities).set({ kind, tags, attributes, updatedAt: new Date() }).where(eq(schema.entities.id, row.id));
    n++;
  }
  return n;
}

export async function runSync(workspaceId: string, providerId: string): Promise<SyncResult> {
  if (providerId === "pinterest") throw new Error("Pinterest 보드는 연결 화면에서 실시간으로 열 수 있어요.");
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
  const refreshed = await refreshExisting(workspaceId, key, result.candidates);
  if (refreshed) result.stats.refreshed = refreshed;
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
