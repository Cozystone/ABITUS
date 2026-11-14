/**
 * Server-side cover cache. Remote covers (Cover Art Archive, Wikimedia Commons, TMDB, og:image) are fetched once,
 * turned into the same thumb/display variants as uploads and served from /api/files, so gallery cards do not depend
 * on third-party latency. The original URL is kept in attributes.coverSource for provenance.
 *
 * Policy: only images the providers publish for embedding (CAA front covers, Commons Special:FilePath thumbnails, TMDB
 * posters, a page's own og:image). https only, no private/loopback hosts (also after redirects), 8 s timeout, 8 MB cap.
 * Any failure leaves the entity exactly as it was (the browser keeps loading the remote URL).
 */
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity } from "@/lib/db/schema";
import { getStorage } from "@/lib/storage";
import { storeImage } from "@/lib/media";

export const COVER_FETCH_TIMEOUT_MS = 8_000;
export const COVER_MAX_BYTES = 8 * 1024 * 1024;
/** At most this many cover downloads run at once (an import slice can schedule hundreds); the rest queue in-process. */
const MAX_CONCURRENT = 4;
let running = 0;
const waiters: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((res) => waiters.push(res));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiters.shift()?.();
  }
}

const USER_AGENT = "ABITUS/0.1 (personal archive; cover cache; +https://motive-blue.vercel.app)";

/** A host we must never fetch server-side: loopback, link-local, private ranges, bare IPs, .local/.internal names. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".test")) return true;
  if (h.startsWith("[") || h.includes(":")) return true; // IPv6 literal
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return true; // any other bare IPv4 literal is not a published cover host either
  }
  return false;
}

/** Remote cover URLs we are allowed to cache: public https, not already served by us. */
export function isCacheableCoverUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (isPrivateHost(u.hostname)) return false;
  return true;
}

export interface FetchedImage {
  data: Buffer;
  contentType: string;
  finalUrl: string;
}

/** Fetch a remote image with timeout, size cap and content-type check. Throws on anything that is not a usable image. */
export async function fetchRemoteImage(url: string, opts: { timeoutMs?: number; maxBytes?: number; fetchImpl?: typeof fetch; allowPrivate?: boolean } = {}): Promise<FetchedImage> {
  const timeoutMs = opts.timeoutMs ?? COVER_FETCH_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? COVER_MAX_BYTES;
  const f = opts.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error(`cover fetch timed out after ${timeoutMs} ms`)), timeoutMs);
  try {
    const res = await f(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": USER_AGENT, Accept: "image/*" } });
    const finalUrl = res.url || url;
    if (!opts.allowPrivate && isPrivateHost(new URL(finalUrl).hostname)) throw new Error("cover redirected to a private host");
    if (!res.ok) throw new Error(`cover fetch failed: HTTP ${res.status}`);
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) throw new Error(`cover is not an image (${contentType || "no content-type"})`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > maxBytes) throw new Error(`cover exceeds ${maxBytes} bytes`);
    if (!res.body) throw new Error("cover has no body");
    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`cover exceeds ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
    return { data: Buffer.concat(chunks), contentType, finalUrl };
  } finally {
    clearTimeout(timer);
  }
}

export type CoverCacheResult = { status: "cached"; entityId: string; coverUrl: string } | { status: "skipped"; entityId: string; reason: string } | { status: "failed"; entityId: string; error: string };

type CoverEntity = Pick<Entity, "id" | "workspaceId" | "coverUrl" | "attributes">;

/** Cache one entity's remote cover; idempotent (a local cover is skipped). Never throws. */
export async function cacheCover(entity: CoverEntity, opts: { fetchImpl?: typeof fetch; allowPrivate?: boolean } = {}): Promise<CoverCacheResult> {
  const { id, coverUrl } = entity;
  if (!coverUrl) return { status: "skipped", entityId: id, reason: "no cover" };
  if (coverUrl.startsWith("/api/files/")) return { status: "skipped", entityId: id, reason: "already local" };
  if (!opts.allowPrivate && !isCacheableCoverUrl(coverUrl)) return { status: "skipped", entityId: id, reason: "not a public https url" };
  try {
    // one retry: the public cover hosts drop a connection now and then
    const attempt = () => fetchRemoteImage(coverUrl, { fetchImpl: opts.fetchImpl, allowPrivate: opts.allowPrivate });
    const fetched = await withSlot(() => attempt().catch(async () => { await new Promise((r) => setTimeout(r, 1500)); return attempt(); }));
    const stored = await storeImage(fetched.data, entity.workspaceId);
    const storage = getStorage();
    const localUrl = storage.publicUrl(stored.displayKey);
    const attrs = { ...(entity.attributes ?? {}) } as Record<string, unknown>;
    const next: Record<string, unknown> = {
      ...attrs,
      width: stored.width,
      height: stored.height,
      thumbKey: stored.thumbKey,
      displayKey: stored.displayKey,
      dominantColor: stored.dominantColor ?? attrs.dominantColor ?? null,
      coverSource: attrs.coverSource ?? coverUrl,
      coverCachedAt: new Date().toISOString(),
    };
    delete next.coverCacheError;
    const db = await getDb();
    await db.update(schema.entities).set({ coverFileKey: stored.displayKey, coverUrl: localUrl, attributes: next, updatedAt: new Date() }).where(eq(schema.entities.id, id));
    return { status: "cached", entityId: id, coverUrl: localUrl };
  } catch (e) {
    const error = (e as Error).message.slice(0, 200);
    try {
      const db = await getDb();
      await db
        .update(schema.entities)
        .set({ attributes: { ...(entity.attributes ?? {}), coverCacheError: error, coverCacheTriedAt: new Date().toISOString() } })
        .where(eq(schema.entities.id, id));
    } catch {
      /* the entity keeps its remote cover either way */
    }
    return { status: "failed", entityId: id, error };
  }
}

/** Cache every remote cover in a workspace. Idempotent: local covers are skipped; earlier failures are retried only with `retryFailed`. */
export async function backfillCovers(workspaceId: string, opts: { retryFailed?: boolean; limit?: number } = {}): Promise<{ scanned: number; cached: number; skipped: number; failed: number; results: CoverCacheResult[] }> {
  const db = await getDb();
  const rows = await db.select({ id: schema.entities.id, workspaceId: schema.entities.workspaceId, coverUrl: schema.entities.coverUrl, attributes: schema.entities.attributes }).from(schema.entities).where(eq(schema.entities.workspaceId, workspaceId));
  const todo = rows.filter((r) => isCacheableCoverUrl(r.coverUrl) && (opts.retryFailed || !(r.attributes as Record<string, unknown>)?.coverCacheError)).slice(0, opts.limit ?? 200);
  const results: CoverCacheResult[] = [];
  // four at a time: polite to the providers, fast enough for a few hundred covers
  for (let i = 0; i < todo.length; i += 4) results.push(...(await Promise.all(todo.slice(i, i + 4).map((r) => cacheCover(r)))));
  return {
    scanned: rows.length,
    cached: results.filter((r) => r.status === "cached").length,
    skipped: rows.length - todo.length + results.filter((r) => r.status === "skipped").length,
    failed: results.filter((r) => r.status === "failed").length,
    results,
  };
}
