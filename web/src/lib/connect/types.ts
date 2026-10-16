/**
 * Provider adapter contract for connected accounts (Track B). Every provider call stays behind a server route; adapters
 * are pure modules (fetch + normalisation) so their mapping can be unit-tested with fixture responses.
 */
import type { EntityCandidate } from "@/lib/providers/types";

export const PROVIDER_IDS = ["spotify", "youtube", "googlephotos", "pinterest", "applemusic", "mock"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export type ProviderStatus = "ready" | "needs_credentials" | "unsupported";

/** How the user authorises: a redirect OAuth flow, MusicKit JS (Apple), or OAuth + a picker session (Google Photos). */
export type AuthKind = "oauth" | "musickit" | "picker";

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  /** ms since epoch */
  expiresAt?: number;
  scopes?: string[];
  externalUserId?: string;
  displayName?: string;
}

export interface FetchLibraryResult {
  candidates: EntityCandidate[];
  /** Opaque cursor the adapter wants back on the next sync (provider-specific incremental fetch). */
  nextCursor?: string;
  stats: Record<string, number | string>;
}

export interface ProviderAdapter {
  id: ProviderId;
  label: string;
  authKind: AuthKind;
  /** Exact env var names the owner must set. */
  envVars: string[];
  scopes: string[];
  /** Key in EntityCandidate.externalIds that identifies an item from this provider (snapshot dedupe). */
  externalIdKey: string;
  /** Short note on the provider's access limits, shown on the card (Korean, provider names in English). */
  limitsKo: string;
  docsUrl?: string;
  status(): ProviderStatus;
  unsupportedReason?: string;
  authorizeUrl?(state: string, codeVerifier: string, redirectUri: string): string;
  exchangeCode?(code: string, codeVerifier: string, redirectUri: string): Promise<OAuthTokens>;
  refresh?(tokens: OAuthTokens): Promise<OAuthTokens>;
  fetchLibrary(tokens: OAuthTokens, cursor?: string): Promise<FetchLibraryResult>;
  revoke?(tokens: OAuthTokens): Promise<void>;
}

export function envPresent(names: string[]): boolean {
  return names.every((n) => !!process.env[n]?.trim());
}

/** Bounded JSON fetch for provider APIs (one retry on 429/5xx with a short back-off). */
export async function providerJson<T>(url: string, init: RequestInit = {}, timeoutMs = 10_000, retries = 1): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, headers: { Accept: "application/json", ...(init.headers ?? {}) } });
    if ((res.status === 429 || res.status >= 500) && retries > 0) {
      clearTimeout(t);
      const retryAfter = Number(res.headers.get("retry-after")) || 0;
      await new Promise((r) => setTimeout(r, Math.min(5000, Math.max(800, retryAfter * 1000))));
      return providerJson<T>(url, init, timeoutMs, retries - 1);
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`${res.status} ${res.statusText} for ${new URL(url).pathname}${body ? `: ${body.slice(0, 200)}` : ""}`);
    }
    if (res.status === 204) return {} as T;
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

export function form(data: Record<string, string>): string {
  return new URLSearchParams(data).toString();
}

export function basicAuth(id: string, secret: string): string {
  return "Basic " + Buffer.from(`${id}:${secret}`).toString("base64");
}

export function yearOf(date?: string | null): number | undefined {
  const m = /^(\d{4})/.exec(date ?? "");
  return m ? Number(m[1]) : undefined;
}
