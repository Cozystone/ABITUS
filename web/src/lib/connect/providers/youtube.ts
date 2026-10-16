/**
 * YouTube Data API v3 adapter (Google OAuth 2.0 + PKCE, scope youtube.readonly: a *sensitive* scope that needs Google
 * OAuth verification before anyone outside the test-user list can use it). Reads the user's playlists and their items,
 * including the "LL" liked-videos playlist. Quota: 10,000 units/day per project; playlists.list and playlistItems.list
 * cost 1 unit per call. Shapes follow developers.google.com/youtube/v3/docs/playlistItems.
 */
import type { EntityCandidate } from "@/lib/providers/types";
import { codeChallenge } from "../pkce";
import { envPresent, form, providerJson, type FetchLibraryResult, type OAuthTokens, type ProviderAdapter } from "../types";

export const GOOGLE_ENV = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
const SCOPES = ["https://www.googleapis.com/auth/youtube.readonly"];
const API = "https://www.googleapis.com/youtube/v3";
const MAX_PLAYLISTS = 10;
const PAGES_PER_PLAYLIST = 4;

export interface YtThumbnails {
  default?: { url: string };
  medium?: { url: string };
  high?: { url: string };
  standard?: { url: string };
  maxres?: { url: string };
}
export interface YtPlaylist {
  id: string;
  snippet?: { title?: string; description?: string };
  contentDetails?: { itemCount?: number };
}
export interface YtPlaylistItem {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    channelTitle?: string;
    videoOwnerChannelTitle?: string;
    videoOwnerChannelId?: string;
    thumbnails?: YtThumbnails;
    resourceId?: { kind?: string; videoId?: string };
  };
  contentDetails?: { videoId?: string; videoPublishedAt?: string };
}
interface YtList<T> {
  items: T[];
  nextPageToken?: string;
}

const PROVIDER = "import:youtube";

export function youtubeItemToCandidate(item: YtPlaylistItem, playlist: { id: string; title: string }): EntityCandidate | null {
  const videoId = item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId;
  const title = item.snippet?.title?.trim();
  if (!videoId || !title || title === "Deleted video" || title === "Private video") return null;
  const th = item.snippet?.thumbnails;
  const channel = item.snippet?.videoOwnerChannelTitle ?? null;
  return {
    kind: "video",
    title,
    subtitle: channel ?? undefined,
    year: /^(\d{4})/.test(item.contentDetails?.videoPublishedAt ?? "") ? Number(item.contentDetails!.videoPublishedAt!.slice(0, 4)) : undefined,
    description: item.snippet?.description?.slice(0, 500) || undefined,
    externalIds: { youtube: videoId },
    attributes: {
      channel,
      channelId: item.snippet?.videoOwnerChannelId ?? null,
      playlist: playlist.title,
      playlistId: playlist.id,
      addedAt: item.snippet?.publishedAt ?? null,
      videoPublishedAt: item.contentDetails?.videoPublishedAt ?? null,
    },
    tags: [playlist.title],
    coverUrl: th?.high?.url ?? th?.medium?.url ?? th?.default?.url,
    provider: PROVIDER,
    providerUrl: `https://www.youtube.com/watch?v=${videoId}`,
    confidence: 0.95,
  };
}

export function normalizeYoutubeLibrary(playlists: { playlist: { id: string; title: string }; items: YtPlaylistItem[] }[]): EntityCandidate[] {
  const out: EntityCandidate[] = [];
  const seen = new Set<string>();
  for (const p of playlists)
    for (const it of p.items) {
      const c = youtubeItemToCandidate(it, p.playlist);
      if (!c || seen.has(c.externalIds.youtube)) continue;
      seen.add(c.externalIds.youtube);
      out.push(c);
    }
  return out;
}

async function googleToken(body: Record<string, string>): Promise<OAuthTokens> {
  const r = await providerJson<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }>("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
  });
  return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresAt: Date.now() + r.expires_in * 1000, scopes: r.scope?.split(" ") };
}

export function googleAuthorizeUrl(scopes: string[], state: string, verifier: string, redirectUri: string): string {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = form({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    state,
    code_challenge: codeChallenge(verifier),
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
  });
  return u.toString();
}

export async function googleExchange(code: string, verifier: string, redirectUri: string): Promise<OAuthTokens> {
  return googleToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier });
}

export async function googleRefresh(tokens: OAuthTokens): Promise<OAuthTokens> {
  if (!tokens.refreshToken) throw new Error("No refresh token");
  const next = await googleToken({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
  return { ...tokens, ...next, refreshToken: next.refreshToken ?? tokens.refreshToken };
}

export async function googleRevoke(tokens: OAuthTokens): Promise<void> {
  const token = tokens.refreshToken ?? tokens.accessToken;
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => undefined);
}

async function list<T>(url: string, token: string, maxPages: number): Promise<T[]> {
  const items: T[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const r = await providerJson<YtList<T>>(`${url}${pageToken ? `&pageToken=${pageToken}` : ""}`, { headers: { Authorization: `Bearer ${token}` } });
    items.push(...(r.items ?? []));
    if (!r.nextPageToken) break;
    pageToken = r.nextPageToken;
  }
  return items;
}

export const youtube: ProviderAdapter = {
  id: "youtube",
  label: "YouTube",
  authKind: "oauth",
  envVars: GOOGLE_ENV,
  scopes: SCOPES,
  externalIdKey: "youtube",
  limitsKo: "youtube.readonly는 민감 범위라 Google OAuth 검증 전에는 테스트 사용자(최대 100명)만 연결 가능. 프로젝트당 하루 10,000 유닛 쿼터.",
  docsUrl: "https://developers.google.com/youtube/v3/docs",
  status: () => (envPresent(GOOGLE_ENV) ? "ready" : "needs_credentials"),
  authorizeUrl: (state, verifier, redirectUri) => googleAuthorizeUrl(SCOPES, state, verifier, redirectUri),
  async exchangeCode(code, verifier, redirectUri) {
    const tokens = await googleExchange(code, verifier, redirectUri);
    const ch = await providerJson<{ items?: { id: string; snippet?: { title?: string } }[] }>(`${API}/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${tokens.accessToken}` } }).catch(() => ({ items: [] }));
    const me = ch.items?.[0];
    return { ...tokens, externalUserId: me?.id, displayName: me?.snippet?.title ?? "YouTube" };
  },
  refresh: googleRefresh,
  revoke: googleRevoke,
  async fetchLibrary(tokens): Promise<FetchLibraryResult> {
    const t = tokens.accessToken;
    const own = await list<YtPlaylist>(`${API}/playlists?part=snippet,contentDetails&mine=true&maxResults=50`, t, 2);
    const targets: { id: string; title: string }[] = [{ id: "LL", title: "Liked videos" }, ...own.slice(0, MAX_PLAYLISTS).map((p) => ({ id: p.id, title: p.snippet?.title ?? "Playlist" }))];
    const playlists: { playlist: { id: string; title: string }; items: YtPlaylistItem[] }[] = [];
    for (const p of targets) {
      const items = await list<YtPlaylistItem>(`${API}/playlistItems?part=snippet,contentDetails&playlistId=${p.id}&maxResults=50`, t, PAGES_PER_PLAYLIST).catch((e: Error) => {
        if (/404/.test(e.message)) return [] as YtPlaylistItem[]; // LL is 404 when the user hides liked videos
        throw e;
      });
      playlists.push({ playlist: p, items });
    }
    const candidates = normalizeYoutubeLibrary(playlists);
    return { candidates, stats: { playlists: targets.length, items: playlists.reduce((n, p) => n + p.items.length, 0), quotaUnitsUsed: 2 + playlists.length * 2 } };
  },
};
