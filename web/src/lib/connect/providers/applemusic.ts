/**
 * Apple Music adapter (MusicKit). Server side: a short-lived ES256 developer token signed with the key from the paid
 * Apple Developer Program (Team ID, Key ID, .p8 private key). Client side: MusicKit JS obtains a Music User Token
 * through authorize(); the page posts it to /api/connect/applemusic/token and it is stored encrypted. The user token
 * expires after roughly six months and cannot be refreshed server-side: the user re-authorises. Library endpoints:
 * api.music.apple.com/v1/me/library/{songs,albums,artists,playlists}; shapes follow developer.apple.com/documentation/applemusicapi.
 */
import type { EntityCandidate } from "@/lib/providers/types";
import { envPresent, providerJson, type FetchLibraryResult, type OAuthTokens, type ProviderAdapter } from "../types";

const ENV = ["APPLE_MUSIC_TEAM_ID", "APPLE_MUSIC_KEY_ID", "APPLE_MUSIC_PRIVATE_KEY"];
const API = "https://api.music.apple.com/v1";
const PROVIDER = "import:applemusic";
const PAGE = 100;
const MAX_PAGES = 10;
const MAX_PLAYLISTS = 10;
/** Music User Tokens last about six months; we store a conservative expiry so the card can say "re-authorise". */
export const USER_TOKEN_TTL_MS = 180 * 86400_000;

export interface AmArtwork {
  url: string;
  width?: number;
  height?: number;
}
export interface AmResource {
  id: string;
  type: string;
  href?: string;
  attributes?: {
    name?: string;
    artistName?: string;
    albumName?: string;
    genreNames?: string[];
    releaseDate?: string;
    durationInMillis?: number;
    trackCount?: number;
    description?: { standard?: string };
    artwork?: AmArtwork;
    url?: string;
    playParams?: { id?: string; catalogId?: string; kind?: string };
    dateAdded?: string;
  };
}
interface AmPage {
  data: AmResource[];
  next?: string;
}

export function artworkUrl(a?: AmArtwork, size = 600): string | undefined {
  if (!a?.url) return undefined;
  return a.url.replace("{w}", String(size)).replace("{h}", String(size));
}

function base(r: AmResource, kind: EntityCandidate["kind"]): EntityCandidate {
  const at = r.attributes ?? {};
  return {
    kind,
    title: at.name ?? "Untitled",
    subtitle: at.artistName,
    year: /^(\d{4})/.test(at.releaseDate ?? "") ? Number(at.releaseDate!.slice(0, 4)) : undefined,
    externalIds: { applemusic: r.id, ...(at.playParams?.catalogId ? { applemusic_catalog: at.playParams.catalogId } : {}) },
    attributes: { artist: at.artistName ?? null, genres: at.genreNames ?? [], addedAt: at.dateAdded ?? null, library: true },
    tags: (at.genreNames ?? []).slice(0, 3),
    coverUrl: artworkUrl(at.artwork),
    provider: PROVIDER,
    providerUrl: at.url,
    confidence: 0.95,
  };
}

export function appleSongToCandidate(r: AmResource): EntityCandidate {
  const c = base(r, "music");
  const at = r.attributes ?? {};
  c.attributes = { ...c.attributes, album: at.albumName ?? null, durationMs: at.durationInMillis ?? null };
  c.worldFacts = [
    ...(at.artistName ? [{ predicate: "performed_by", objectTitle: at.artistName, objectKind: "artist" as const }] : []),
    ...(at.albumName ? [{ predicate: "appears_on", objectTitle: at.albumName, objectKind: "album" as const }] : []),
  ];
  return c;
}

export function appleAlbumToCandidate(r: AmResource): EntityCandidate {
  const c = base(r, "album");
  const at = r.attributes ?? {};
  c.attributes = { ...c.attributes, trackCount: at.trackCount ?? null };
  c.worldFacts = at.artistName ? [{ predicate: "created_by", objectTitle: at.artistName, objectKind: "artist" }] : [];
  return c;
}

export function appleArtistToCandidate(r: AmResource): EntityCandidate {
  const c = base(r, "artist");
  c.subtitle = undefined;
  c.worldFacts = (r.attributes?.genreNames ?? []).slice(0, 3).map((g) => ({ predicate: "has_genre", objectTitle: g, objectKind: "object" as const }));
  return c;
}

export function normalizeAppleLibrary(lib: { songs: AmResource[]; albums: AmResource[]; artists: AmResource[]; playlists: { playlist: AmResource; tracks: AmResource[] }[] }): EntityCandidate[] {
  const out: EntityCandidate[] = [];
  const seen = new Set<string>();
  const push = (c: EntityCandidate) => {
    if (seen.has(c.externalIds.applemusic)) return;
    seen.add(c.externalIds.applemusic);
    out.push(c);
  };
  // artists → albums → songs, so world facts link to the real items (see normalizeSpotifyLibrary)
  for (const a of lib.artists) push(appleArtistToCandidate(a));
  for (const a of lib.albums) push(appleAlbumToCandidate(a));
  for (const s of lib.songs) push(appleSongToCandidate(s));
  for (const p of lib.playlists)
    for (const t of p.tracks) {
      const c = appleSongToCandidate(t);
      const name = p.playlist.attributes?.name;
      if (name) {
        c.tags = [...new Set([...(c.tags ?? []), name])];
        c.attributes = { ...c.attributes, playlist: name };
      }
      push(c);
    }
  return out;
}

/** The ES256 developer token (12 h). Requires the paid Apple Developer Program; the .p8 key is read from env. */
export async function developerToken(): Promise<string> {
  const { SignJWT, importPKCS8 } = await import("jose");
  const pem = (process.env.APPLE_MUSIC_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  const key = await importPKCS8(pem, "ES256");
  return new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: process.env.APPLE_MUSIC_KEY_ID! }).setIssuer(process.env.APPLE_MUSIC_TEAM_ID!).setIssuedAt().setExpirationTime("12h").sign(key);
}

async function page(path: string, dev: string, user: string, maxPages: number): Promise<AmResource[]> {
  const out: AmResource[] = [];
  let next: string | undefined = `${path}${path.includes("?") ? "&" : "?"}limit=${PAGE}`;
  for (let i = 0; i < maxPages && next; i++) {
    const r: AmPage = await providerJson<AmPage>(`${API}${next.startsWith("/v1") ? next.slice(3) : next}`, { headers: { Authorization: `Bearer ${dev}`, "Music-User-Token": user } });
    out.push(...(r.data ?? []));
    next = r.next;
  }
  return out;
}

export const applemusic: ProviderAdapter = {
  id: "applemusic",
  label: "Apple Music",
  authKind: "musickit",
  envVars: ENV,
  scopes: ["library (MusicKit user token)"],
  externalIdKey: "applemusic",
  limitsKo: "유료 Apple Developer Program 필요. MusicKit 사용자 토큰은 약 6개월 뒤 만료되어 다시 승인해야 함.",
  docsUrl: "https://developer.apple.com/documentation/applemusicapi",
  status: () => (envPresent(ENV) ? "ready" : "needs_credentials"),
  async fetchLibrary(tokens): Promise<FetchLibraryResult> {
    const dev = await developerToken();
    const user = tokens.accessToken;
    const songs = await page("/me/library/songs", dev, user, MAX_PAGES);
    const albums = await page("/me/library/albums", dev, user, MAX_PAGES);
    const artists = await page("/me/library/artists", dev, user, 3);
    const playlists = (await page("/me/library/playlists", dev, user, 1)).slice(0, MAX_PLAYLISTS);
    const withTracks: { playlist: AmResource; tracks: AmResource[] }[] = [];
    for (const p of playlists) withTracks.push({ playlist: p, tracks: await page(`/me/library/playlists/${p.id}/tracks`, dev, user, 2).catch(() => []) });
    const candidates = normalizeAppleLibrary({ songs, albums, artists, playlists: withTracks });
    return { candidates, stats: { songs: songs.length, albums: albums.length, artists: artists.length, playlists: playlists.length } };
  },
};

export type { OAuthTokens };
