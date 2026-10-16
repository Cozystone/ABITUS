/**
 * Mock provider: an in-app fake authorization server so the whole OAuth loop (start -> consent -> callback -> token
 * exchange -> sync -> import job -> re-sync) can be proven end-to-end without real credentials. Registered only when
 * MOTIVE_MOCK_OAUTH=1. Routes: /api/connect/mock/authorize (consent page) and /api/connect/mock/token.
 */
import type { EntityCandidate } from "@/lib/providers/types";
import { codeChallenge } from "../pkce";
import { providerJson, form, type FetchLibraryResult, type OAuthTokens, type ProviderAdapter } from "../types";

export const MOCK_ENABLED = () => process.env.MOTIVE_MOCK_OAUTH === "1";
const PROVIDER = "import:mock";

/** 1x1 PNG used as every mock cover: data: URLs are not cacheable, so a sync never opens network connections. */
export const MOCK_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

export interface MockItem {
  id: string;
  kind: "music" | "album" | "artist" | "video" | "image";
  title: string;
  subtitle?: string;
  year?: number;
  cover?: string;
  url?: string;
  tags?: string[];
}

/** Artists first, then albums, then tracks: world facts (performed_by / appears_on) then link to the real items. */
export const MOCK_LIBRARY: MockItem[] = [
  { id: "mock:artist:1", kind: "artist", title: "Mock Artist", cover: MOCK_PNG, url: "https://example.com/artist/1", tags: ["ambient"] },
  { id: "mock:album:1", kind: "album", title: "Mock Album", subtitle: "Mock Artist", year: 2019, cover: MOCK_PNG, url: "https://example.com/album/1" },
  { id: "mock:track:1", kind: "music", title: "Mock Song One", subtitle: "Mock Artist", year: 2019, cover: MOCK_PNG, url: "https://example.com/track/1", tags: ["mock"] },
  { id: "mock:track:2", kind: "music", title: "Mock Song Two", subtitle: "Mock Artist", year: 2021, cover: MOCK_PNG, url: "https://example.com/track/2", tags: ["mock"] },
  { id: "mock:video:1", kind: "video", title: "Mock Video", subtitle: "Mock Channel", year: 2020, cover: MOCK_PNG, url: "https://example.com/watch?v=mock1", tags: ["Liked videos"] },
  { id: "mock:image:1", kind: "image", title: "Mock Image", cover: MOCK_PNG, tags: ["board: moodboard"] },
];

export function mockItemToCandidate(it: MockItem): EntityCandidate {
  const facts: EntityCandidate["worldFacts"] = [];
  if ((it.kind === "music" || it.kind === "album") && it.subtitle) facts.push({ predicate: it.kind === "music" ? "performed_by" : "created_by", objectTitle: it.subtitle, objectKind: "artist", objectExternalIds: { mock: "mock:artist:1" } });
  return {
    kind: it.kind,
    title: it.title,
    subtitle: it.subtitle,
    year: it.year,
    externalIds: { mock: it.id },
    attributes: { mockId: it.id, ...(it.subtitle ? { artist: it.subtitle } : {}) },
    tags: it.tags ?? [],
    coverUrl: it.cover,
    provider: PROVIDER,
    providerUrl: it.url,
    confidence: 1,
    worldFacts: facts,
  };
}

export function normalizeMockLibrary(items: MockItem[] = MOCK_LIBRARY): EntityCandidate[] {
  return items.map(mockItemToCandidate);
}

function originOf(redirectUri: string): string {
  return new URL(redirectUri).origin;
}

export const mock: ProviderAdapter = {
  id: "mock",
  label: "Mock provider",
  authKind: "oauth",
  envVars: ["MOTIVE_MOCK_OAUTH"],
  scopes: ["library-read"],
  externalIdKey: "mock",
  limitsKo: "테스트 전용 가짜 제공자. MOTIVE_MOCK_OAUTH=1일 때만 나타나며 6개의 고정 항목을 돌려줌.",
  status: () => (MOCK_ENABLED() ? "ready" : "unsupported"),
  unsupportedReason: "MOTIVE_MOCK_OAUTH=1 일 때만 사용 가능",
  authorizeUrl(state, verifier, redirectUri) {
    const u = new URL("/api/connect/mock/authorize", originOf(redirectUri));
    u.search = form({ state, code_challenge: codeChallenge(verifier), redirect_uri: redirectUri, scope: "library-read" });
    return u.toString();
  },
  async exchangeCode(code, verifier, redirectUri) {
    const r = await providerJson<{ access_token: string; refresh_token: string; expires_in: number; user: { id: string; name: string } }>(new URL("/api/connect/mock/token", originOf(redirectUri)).toString(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri }),
    });
    return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresAt: Date.now() + r.expires_in * 1000, scopes: ["library-read"], externalUserId: r.user.id, displayName: r.user.name };
  },
  async refresh(tokens) {
    return { ...tokens, accessToken: `mock-access-${Date.now()}`, expiresAt: Date.now() + 3600_000 };
  },
  async fetchLibrary(tokens): Promise<FetchLibraryResult> {
    if (!tokens.accessToken.startsWith("mock-access-")) throw new Error("401 mock: invalid access token");
    const candidates = normalizeMockLibrary();
    return { candidates, nextCursor: `snapshot-${MOCK_LIBRARY.length}`, stats: { items: candidates.length } };
  },
  async revoke() {
    /* nothing remote to revoke */
  },
};

export type { OAuthTokens };
