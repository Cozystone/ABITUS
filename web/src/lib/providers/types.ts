import type { EntityKind } from "@/lib/db/schema";

/** A candidate cultural entity returned by a metadata provider. Never AI-generated text. */
export interface EntityCandidate {
  kind: EntityKind;
  title: string;
  subtitle?: string;
  description?: string;
  year?: number;
  externalIds: Record<string, string>;
  attributes: Record<string, unknown>;
  tags?: string[];
  coverUrl?: string;
  /** Provider that produced this candidate (musicbrainz, wikidata, tmdb, opengraph). */
  provider: string;
  providerUrl?: string;
  confidence: number;
  /** Facts for the WORLD graph derived from provider data: [predicate, object title, object kind, external id?]. */
  worldFacts?: WorldFact[];
}

export interface WorldFact {
  predicate: string;
  objectTitle: string;
  objectKind: EntityKind;
  objectExternalIds?: Record<string, string>;
}

export interface ProviderContext {
  fetch?: typeof fetch;
}

export const USER_AGENT = "ABITUS/0.1 (personal taste OS; https://motive.local; contact: dev@motive.local)";

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 8000, retries = 2): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(init.headers ?? {}) },
    });
    if ((res.status === 503 || res.status === 429) && retries > 0) {
      // Rate-limited public APIs (MusicBrainz) — back off and retry politely.
      clearTimeout(t);
      const retryAfter = Number(res.headers.get("retry-after")) || 0;
      await new Promise((r) => setTimeout(r, Math.max(1500, retryAfter * 1000)));
      return fetchJson<T>(url, init, timeoutMs, retries - 1);
    }
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

/** Simple per-host rate limiter (MusicBrainz requires ≤ 1 req/s). */
const lastCall = new Map<string, number>();
export async function rateLimit(host: string, minIntervalMs: number): Promise<void> {
  const now = Date.now();
  const prev = lastCall.get(host) ?? 0;
  const next = Math.max(now, prev + minIntervalMs);
  lastCall.set(host, next);
  const wait = next - now;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

}
