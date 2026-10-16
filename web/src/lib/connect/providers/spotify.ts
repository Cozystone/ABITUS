/**
 * Spotify Web API adapter (Authorization Code + PKCE). Reads the user's saved tracks, saved albums, playlists, top
 * artists and followed artists. Development mode caps an app at 5 allow-listed users and requires the app owner to
 * hold Premium; extended quota is only granted to organisations with >= 250k MAU (see docs/INTEGRATIONS.md).
 * Response shapes follow developer.spotify.com/documentation/web-api (Track / Album / Artist / Playlist objects).
 */
import type { EntityCandidate } from "@/lib/providers/types";
import { codeChallenge } from "../pkce";
import { basicAuth, envPresent, form, providerJson, yearOf, type FetchLibraryResult, type OAuthTokens, type ProviderAdapter } from "../types";

const ENV = ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"];
const SCOPES = ["user-library-read", "playlist-read-private", "user-top-read", "user-follow-read"];
const API = "https://api.spotify.com/v1";
const PAGE_LIMIT = 50;
const MAX_PAGES = 10;
const MAX_PLAYLISTS = 10;

interface SpImage {
  url: string;
  width?: number | null;
  height?: number | null;
}
export interface SpArtist {
  id: string;
  uri: string;
  name: string;
  images?: SpImage[];
  genres?: string[];
  external_urls?: { spotify?: string };
}
export interface SpAlbum {
  id: string;
  uri: string;
  name: string;
  release_date?: string;
  images?: SpImage[];
  artists?: SpArtist[];
  total_tracks?: number;
  album_type?: string;
  external_urls?: { spotify?: string };
}
export interface SpTrack {
  id: string;
  uri: string;
  name: string;
  duration_ms?: number;
  explicit?: boolean;
  album?: SpAlbum;
  artists?: SpArtist[];
  external_urls?: { spotify?: string };
  external_ids?: { isrc?: string };
}
export interface SpPlaylist {
  id: string;
  name: string;
  tracks?: { total?: number };
}
interface Paging<T> {
  items: T[];
  next: string | null;
  total?: number;
}

const PROVIDER = "import:spotify";

export function spotifyTrackToCandidate(t: SpTrack, ctx: { addedAt?: string; playlist?: string } = {}): EntityCandidate {
  const artist = t.artists?.[0];
  return {
    kind: "music",
    title: t.name,
    subtitle: artist?.name,
    year: yearOf(t.album?.release_date),
    externalIds: { spotify: t.uri, ...(t.external_ids?.isrc ? { isrc: t.external_ids.isrc } : {}) },
    attributes: {
      artist: artist?.name ?? null,
      album: t.album?.name ?? null,
      durationMs: t.duration_ms ?? null,
      spotifyId: t.id,
      addedAt: ctx.addedAt ?? null,
      playlist: ctx.playlist ?? null,
    },
    tags: ctx.playlist ? [ctx.playlist] : [],
    coverUrl: t.album?.images?.[0]?.url,
    provider: PROVIDER,
    providerUrl: t.external_urls?.spotify,
    confidence: 0.95,
    worldFacts: [
      ...(t.artists ?? []).slice(0, 3).map((a) => ({ predicate: "performed_by", objectTitle: a.name, objectKind: "artist" as const, objectExternalIds: { spotify: a.uri } })),
      ...(t.album ? [{ predicate: "appears_on", objectTitle: t.album.name, objectKind: "album" as const, objectExternalIds: { spotify: t.album.uri } }] : []),
    ],
  };
}

export function spotifyAlbumToCandidate(a: SpAlbum, ctx: { addedAt?: string } = {}): EntityCandidate {
  const artist = a.artists?.[0];
  return {
    kind: "album",
    title: a.name,
    subtitle: artist?.name,
    year: yearOf(a.release_date),
    externalIds: { spotify: a.uri },
    attributes: { artist: artist?.name ?? null, totalTracks: a.total_tracks ?? null, albumType: a.album_type ?? null, spotifyId: a.id, addedAt: ctx.addedAt ?? null },
    tags: [],
    coverUrl: a.images?.[0]?.url,
    provider: PROVIDER,
    providerUrl: a.external_urls?.spotify,
    confidence: 0.95,
    worldFacts: (a.artists ?? []).slice(0, 3).map((ar) => ({ predicate: "created_by", objectTitle: ar.name, objectKind: "artist" as const, objectExternalIds: { spotify: ar.uri } })),
  };
}

export function spotifyArtistToCandidate(a: SpArtist, ctx: { source: "top" | "following" }): EntityCandidate {
  return {
    kind: "artist",
    title: a.name,
    externalIds: { spotify: a.uri },
    attributes: { spotifyId: a.id, genres: a.genres ?? [], listedAs: ctx.source },
    tags: (a.genres ?? []).slice(0, 4),
    coverUrl: a.images?.[0]?.url,
    provider: PROVIDER,
    providerUrl: a.external_urls?.spotify,
    confidence: 0.95,
    worldFacts: (a.genres ?? []).slice(0, 3).map((g) => ({ predicate: "has_genre", objectTitle: g, objectKind: "object" as const })),
  };
}

export interface SpotifyLibraryFixture {
  tracks: { added_at?: string; track: SpTrack | null }[];
  albums: { added_at?: string; album: SpAlbum }[];
  playlists: { playlist: SpPlaylist; items: { added_at?: string; track: SpTrack | null }[] }[];
  topArtists: SpArtist[];
  following: SpArtist[];
}

/**
 * Pure mapping of the raw library to candidates (first occurrence per URI wins; playlist tracks carry the playlist
 * tag). Artists come first, then albums, then tracks, so the world facts of later items link to the real entities
 * instead of creating fact nodes that the item itself would then collide with.
 */
export function normalizeSpotifyLibrary(lib: SpotifyLibraryFixture): EntityCandidate[] {
  const out: EntityCandidate[] = [];
  const seen = new Set<string>();
  const push = (c: EntityCandidate) => {
    if (seen.has(c.externalIds.spotify)) return;
    seen.add(c.externalIds.spotify);
    out.push(c);
  };
  for (const a of lib.topArtists) push(spotifyArtistToCandidate(a, { source: "top" }));
  for (const a of lib.following) push(spotifyArtistToCandidate(a, { source: "following" }));
  for (const it of lib.albums) if (it.album?.uri) push(spotifyAlbumToCandidate(it.album, { addedAt: it.added_at }));
  for (const it of lib.tracks) if (it.track?.uri) push(spotifyTrackToCandidate(it.track, { addedAt: it.added_at }));
  for (const p of lib.playlists) for (const it of p.items) if (it.track?.uri && !it.track.uri.includes(":local:")) push(spotifyTrackToCandidate(it.track, { addedAt: it.added_at, playlist: p.playlist.name }));
  return out;
}

async function page<T>(url: string, token: string, maxPages = MAX_PAGES): Promise<T[]> {
  const items: T[] = [];
  let next: string | null = url;
  for (let i = 0; i < maxPages && next; i++) {
    const res: Paging<T> = await providerJson<Paging<T>>(next, { headers: { Authorization: `Bearer ${token}` } });
    items.push(...res.items);
    next = res.next;
  }
  return items;
}

async function tokenRequest(body: Record<string, string>): Promise<OAuthTokens> {
  const r = await providerJson<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }>("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: basicAuth(process.env.SPOTIFY_CLIENT_ID!, process.env.SPOTIFY_CLIENT_SECRET!), "Content-Type": "application/x-www-form-urlencoded" },
    body: form(body),
  });
  return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresAt: Date.now() + r.expires_in * 1000, scopes: r.scope?.split(" ") };
}

export const spotify: ProviderAdapter = {
  id: "spotify",
  label: "Spotify",
  authKind: "oauth",
  envVars: ENV,
  scopes: SCOPES,
  externalIdKey: "spotify",
  limitsKo: "개발 모드: 허용 목록에 등록한 최대 5명만 연결 가능, 앱 소유자는 Premium 필요. 확장 쿼터는 월 25만 활성 사용자 이상인 조직만 신청 가능.",
  docsUrl: "https://developer.spotify.com/documentation/web-api",
  status: () => (envPresent(ENV) ? "ready" : "needs_credentials"),
  authorizeUrl(state, verifier, redirectUri) {
    const u = new URL("https://accounts.spotify.com/authorize");
    u.search = form({
      client_id: process.env.SPOTIFY_CLIENT_ID!,
      response_type: "code",
      redirect_uri: redirectUri,
      scope: SCOPES.join(" "),
      state,
      code_challenge_method: "S256",
      code_challenge: codeChallenge(verifier),
    });
    return u.toString();
  },
  async exchangeCode(code, verifier, redirectUri) {
    const tokens = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier });
    const me = await providerJson<{ id: string; display_name?: string }>(`${API}/me`, { headers: { Authorization: `Bearer ${tokens.accessToken}` } });
    return { ...tokens, externalUserId: me.id, displayName: me.display_name ?? me.id };
  },
  async refresh(tokens) {
    if (!tokens.refreshToken) throw new Error("No refresh token");
    const next = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
    return { ...tokens, ...next, refreshToken: next.refreshToken ?? tokens.refreshToken };
  },
  async fetchLibrary(tokens): Promise<FetchLibraryResult> {
    const t = tokens.accessToken;
    const tracks = await page<{ added_at?: string; track: SpTrack | null }>(`${API}/me/tracks?limit=${PAGE_LIMIT}`, t);
    const albums = await page<{ added_at?: string; album: SpAlbum }>(`${API}/me/albums?limit=${PAGE_LIMIT}`, t);
    const playlists = (await page<SpPlaylist>(`${API}/me/playlists?limit=${PAGE_LIMIT}`, t, 2)).slice(0, MAX_PLAYLISTS);
    const playlistItems: SpotifyLibraryFixture["playlists"] = [];
    for (const p of playlists) {
      const items = await page<{ added_at?: string; track: SpTrack | null }>(`${API}/playlists/${p.id}/tracks?limit=100`, t, 2);
      playlistItems.push({ playlist: p, items });
    }
    const topArtists = await page<SpArtist>(`${API}/me/top/artists?limit=${PAGE_LIMIT}`, t, 1);
    const following = await providerJson<{ artists: Paging<SpArtist> }>(`${API}/me/following?type=artist&limit=${PAGE_LIMIT}`, { headers: { Authorization: `Bearer ${t}` } }).then((r) => r.artists.items);
    const candidates = normalizeSpotifyLibrary({ tracks, albums, playlists: playlistItems, topArtists, following });
    return {
      candidates,
      stats: { savedTracks: tracks.length, savedAlbums: albums.length, playlists: playlists.length, playlistTracks: playlistItems.reduce((n, p) => n + p.items.length, 0), topArtists: topArtists.length, following: following.length },
    };
  },
  // Spotify has no token-revocation endpoint; the user removes the app at spotify.com/account/apps.
};
