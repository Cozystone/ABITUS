/**
 * One normalisation test per adapter: a small fixture written from the official response shapes maps to candidates
 * with the right kind, external id, cover and provenance. Network code is not exercised here.
 */
import { describe, it, expect, afterEach } from "vitest";
import { normalizeSpotifyLibrary, spotify } from "./spotify";
import { normalizeYoutubeLibrary, youtube } from "./youtube";
import { pickedItemToCandidate, googlephotos } from "./googlephotos";
import { normalizePinterestLibrary, pinterest, type Pin } from "./pinterest";
import { normalizeAppleLibrary, artworkUrl, applemusic } from "./applemusic";
import { normalizeMockLibrary, mock, MOCK_LIBRARY } from "./mock";

const saved = { ...process.env };
afterEach(() => {
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
});

describe("spotify", () => {
  it("maps tracks, albums, playlist items and artists; first URI wins", () => {
    const artist = { id: "a1", uri: "spotify:artist:a1", name: "Alice Coltrane", images: [{ url: "https://i.scdn.co/artist.jpg" }], genres: ["spiritual jazz", "free jazz"], external_urls: { spotify: "https://open.spotify.com/artist/a1" } };
    const album = { id: "b1", uri: "spotify:album:b1", name: "Journey in Satchidananda", release_date: "1971-02-01", images: [{ url: "https://i.scdn.co/album.jpg", width: 640 }], artists: [artist], total_tracks: 5, album_type: "album", external_urls: { spotify: "https://open.spotify.com/album/b1" } };
    const track = { id: "t1", uri: "spotify:track:t1", name: "Shiva-Loka", duration_ms: 384000, album, artists: [artist], external_urls: { spotify: "https://open.spotify.com/track/t1" }, external_ids: { isrc: "USAB12345678" } };
    const c = normalizeSpotifyLibrary({
      tracks: [{ added_at: "2024-03-01T00:00:00Z", track }],
      albums: [{ added_at: "2024-03-02T00:00:00Z", album }],
      playlists: [{ playlist: { id: "p1", name: "Late nights" }, items: [{ track }, { track: { ...track, id: "t2", uri: "spotify:track:t2", name: "Something" } }, { track: null }, { track: { ...track, uri: "spotify:local:x" } }] }],
      topArtists: [artist],
      following: [artist, { ...artist, id: "a2", uri: "spotify:artist:a2", name: "Pharoah Sanders", genres: [] }],
    });
    expect(c.map((x) => x.externalIds.spotify)).toEqual(["spotify:artist:a1", "spotify:artist:a2", "spotify:album:b1", "spotify:track:t1", "spotify:track:t2"]);
    const t = c[3];
    expect(t).toMatchObject({ kind: "music", title: "Shiva-Loka", subtitle: "Alice Coltrane", year: 1971, coverUrl: "https://i.scdn.co/album.jpg", provider: "import:spotify", providerUrl: "https://open.spotify.com/track/t1" });
    expect(t.externalIds.isrc).toBe("USAB12345678");
    expect(t.worldFacts).toEqual([
      { predicate: "performed_by", objectTitle: "Alice Coltrane", objectKind: "artist", objectExternalIds: { spotify: "spotify:artist:a1" } },
      { predicate: "appears_on", objectTitle: "Journey in Satchidananda", objectKind: "album", objectExternalIds: { spotify: "spotify:album:b1" } },
    ]);
    expect(c[2]).toMatchObject({ kind: "album", year: 1971, attributes: { totalTracks: 5 } });
    expect(c[4].tags).toEqual(["Late nights"]);
    expect(c[0]).toMatchObject({ kind: "artist", tags: ["spiritual jazz", "free jazz"], coverUrl: "https://i.scdn.co/artist.jpg" });
  });
  it("reports needs_credentials without env and builds a PKCE authorize URL with env", () => {
    delete process.env.SPOTIFY_CLIENT_ID;
    delete process.env.SPOTIFY_CLIENT_SECRET;
    expect(spotify.status()).toBe("needs_credentials");
    process.env.SPOTIFY_CLIENT_ID = "cid";
    process.env.SPOTIFY_CLIENT_SECRET = "sec";
    expect(spotify.status()).toBe("ready");
    const u = new URL(spotify.authorizeUrl!("st", "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", "https://motive-blue.vercel.app/api/connect/spotify/callback"));
    expect(u.origin + u.pathname).toBe("https://accounts.spotify.com/authorize");
    expect(u.searchParams.get("code_challenge")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(u.searchParams.get("scope")).toBe("user-library-read playlist-read-private user-top-read user-follow-read");
    expect(u.searchParams.get("state")).toBe("st");
  });
});

describe("youtube", () => {
  it("maps playlist items to video candidates and drops deleted/private videos", () => {
    const item = (videoId: string, title: string) => ({
      id: `pi-${videoId}`,
      snippet: { title, description: "desc", publishedAt: "2024-05-01T10:00:00Z", videoOwnerChannelTitle: "Some Channel", videoOwnerChannelId: "UC1", thumbnails: { default: { url: "https://i.ytimg.com/vi/x/default.jpg" }, high: { url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` } }, resourceId: { kind: "youtube#video", videoId } },
      contentDetails: { videoId, videoPublishedAt: "2019-07-04T00:00:00Z" },
    });
    const c = normalizeYoutubeLibrary([
      { playlist: { id: "LL", title: "Liked videos" }, items: [item("abc123", "Koyaanisqatsi excerpt"), item("gone", "Deleted video")] },
      { playlist: { id: "PL1", title: "Architecture" }, items: [item("abc123", "Koyaanisqatsi excerpt"), item("def456", "Barbican tour")] },
    ]);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ kind: "video", title: "Koyaanisqatsi excerpt", subtitle: "Some Channel", year: 2019, externalIds: { youtube: "abc123" }, coverUrl: "https://i.ytimg.com/vi/abc123/hqdefault.jpg", providerUrl: "https://www.youtube.com/watch?v=abc123", provider: "import:youtube", tags: ["Architecture"] });
    // a like is a statement, not a tag; the named playlist is the tag; one candidate per video
    expect(c[0].attributes).toMatchObject({ liked: true, playlists: ["Architecture"], playlist: "Architecture" });
    expect(c[1].tags).toEqual(["Architecture"]);
    expect(c[1].attributes.liked).toBe(false);
    // details make a music video music and add its topics
    const withDetails = normalizeYoutubeLibrary(
      [{ playlist: { id: "LL", title: "Liked videos" }, items: [item("abc123", "A song")] }],
      new Map([["abc123", { id: "abc123", snippet: { categoryId: "10" }, topicDetails: { topicCategories: ["https://en.wikipedia.org/wiki/Music", "https://en.wikipedia.org/wiki/Hip_hop_music"] } }]]),
    );
    expect(withDetails[0]).toMatchObject({ kind: "music", tags: ["Hip hop music"] });
  });
  it("needs the Google client env", () => {
    delete process.env.GOOGLE_CLIENT_ID;
    expect(youtube.status()).toBe("needs_credentials");
    process.env.GOOGLE_CLIENT_ID = "g";
    process.env.GOOGLE_CLIENT_SECRET = "s";
    expect(youtube.status()).toBe("ready");
    const u = new URL(youtube.authorizeUrl!("st", "ver", "http://localhost:3131/api/connect/youtube/callback"));
    expect(u.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/youtube.readonly");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
  });
});

describe("googlephotos (picker)", () => {
  it("maps a picked photo and skips videos", () => {
    const c = pickedItemToCandidate({ id: "m1", createTime: "2023-08-12T09:00:00Z", type: "PHOTO", mediaFile: { baseUrl: "https://lh3.googleusercontent.com/x", mimeType: "image/jpeg", filename: "IMG_0042.jpg", mediaFileMetadata: { width: 4032, height: 3024, cameraMake: "Apple", cameraModel: "iPhone 13" } } });
    expect(c).toMatchObject({ kind: "image", title: "IMG_0042", externalIds: { googlephotos: "m1" }, provider: "import:googlephotos", attributes: { width: 4032, camera: "Apple iPhone 13", takenAt: "2023-08-12T09:00:00Z" } });
    expect(pickedItemToCandidate({ id: "v1", type: "VIDEO", mediaFile: { baseUrl: "https://x" } })).toBeNull();
    expect(googlephotos.authKind).toBe("picker");
    expect(googlephotos.scopes).toEqual(["https://www.googleapis.com/auth/photospicker.mediaitems.readonly"]);
  });
  it("never offers a library read", async () => {
    const r = await googlephotos.fetchLibrary({ accessToken: "x" });
    expect(r.candidates).toEqual([]);
  });
});

describe("pinterest", () => {
  it("maps pins with a link to url candidates and image-only pins to images, board as tag", () => {
    const pins: Pin[] = [
      { id: "p1", created_at: "2024-01-01T00:00:00", title: "Brutalist stair", link: "https://example.org/stair", board_id: "b1", media: { media_type: "image", images: { "150x150": { url: "https://i.pinimg.com/150x150/a.jpg" }, "1200x": { url: "https://i.pinimg.com/1200x/a.jpg" } } } },
      { id: "p2", title: "", description: "A moodboard pin\nmore", link: "", board_id: "b1", dominant_color: "#c0c0c0", media: { images: { "600x315": { url: "https://i.pinimg.com/600x315/b.jpg" } } } },
      { id: "p3", title: "No media", link: null, media: {} },
    ];
    const c = normalizePinterestLibrary([{ board: { id: "b1", name: "Concrete" }, pins }]);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ kind: "url", title: "Brutalist stair", externalIds: { pinterest: "p1", url: "https://example.org/stair" }, coverUrl: "https://i.pinimg.com/1200x/a.jpg", tags: ["Concrete"], providerUrl: "https://www.pinterest.com/pin/p1/", provider: "import:pinterest" });
    expect(c[1]).toMatchObject({ kind: "image", title: "A moodboard pin", externalIds: { pinterest: "p2" }, coverUrl: "https://i.pinimg.com/600x315/b.jpg", attributes: { board: "Concrete", dominantColor: "#c0c0c0" } });
  });
  it("needs its env and sends state without PKCE", () => {
    delete process.env.PINTEREST_CLIENT_ID;
    expect(pinterest.status()).toBe("needs_credentials");
    process.env.PINTEREST_CLIENT_ID = "p";
    process.env.PINTEREST_CLIENT_SECRET = "s";
    const u = new URL(pinterest.authorizeUrl!("st", "ver", "http://localhost:3131/api/connect/pinterest/callback"));
    expect(u.searchParams.get("scope")).toBe("boards:read,pins:read,user_accounts:read");
    expect(u.searchParams.get("state")).toBe("st");
  });
});

describe("applemusic", () => {
  it("maps library songs/albums/artists and resolves artwork to 600x600", () => {
    const song = { id: "i.song1", type: "library-songs", attributes: { name: "Blue in Green", artistName: "Miles Davis", albumName: "Kind of Blue", genreNames: ["Jazz"], releaseDate: "1959-08-17", durationInMillis: 337000, artwork: { url: "https://is1-ssl.mzstatic.com/image/thumb/x/{w}x{h}bb.jpg", width: 1200, height: 1200 }, playParams: { id: "i.song1", catalogId: "1234" }, dateAdded: "2024-02-02T00:00:00Z" } };
    const album = { id: "l.alb1", type: "library-albums", attributes: { name: "Kind of Blue", artistName: "Miles Davis", trackCount: 5, artwork: { url: "https://x/{w}x{h}.jpg" } } };
    const artist = { id: "r.art1", type: "library-artists", attributes: { name: "Miles Davis" } };
    const c = normalizeAppleLibrary({ songs: [song], albums: [album], artists: [artist], playlists: [{ playlist: { id: "p.1", type: "library-playlists", attributes: { name: "Night drive" } }, tracks: [{ ...song, id: "i.song2", attributes: { ...song.attributes, name: "So What" } }] }] });
    expect(c.map((x) => x.externalIds.applemusic)).toEqual(["r.art1", "l.alb1", "i.song1", "i.song2"]);
    expect(c[2]).toMatchObject({ kind: "music", title: "Blue in Green", subtitle: "Miles Davis", year: 1959, coverUrl: "https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg", externalIds: { applemusic_catalog: "1234" }, provider: "import:applemusic" });
    expect(c[2].worldFacts).toEqual([
      { predicate: "performed_by", objectTitle: "Miles Davis", objectKind: "artist" },
      { predicate: "appears_on", objectTitle: "Kind of Blue", objectKind: "album" },
    ]);
    expect(c[1]).toMatchObject({ kind: "album", coverUrl: "https://x/600x600.jpg" });
    expect(c[0]).toMatchObject({ kind: "artist", subtitle: undefined });
    expect(c[3].tags).toContain("Night drive");
    expect(artworkUrl(undefined)).toBeUndefined();
  });
  it("needs the developer program credentials and uses MusicKit instead of a redirect", () => {
    delete process.env.APPLE_MUSIC_TEAM_ID;
    expect(applemusic.status()).toBe("needs_credentials");
    expect(applemusic.authKind).toBe("musickit");
    expect(applemusic.authorizeUrl).toBeUndefined();
  });
});

describe("mock", () => {
  it("returns 6 fixed candidates (2 music, 1 album, 1 artist, 1 video, 1 image with a cover)", () => {
    const c = normalizeMockLibrary();
    expect(c).toHaveLength(6);
    expect(c.map((x) => x.kind)).toEqual(["artist", "album", "music", "music", "video", "image"]);
    expect(c.every((x) => x.provider === "import:mock" && x.externalIds.mock)).toBe(true);
    expect(c[5].coverUrl?.startsWith("data:image/png;base64,")).toBe(true);
    expect(c[2].worldFacts?.[0]).toMatchObject({ predicate: "performed_by", objectTitle: "Mock Artist" });
    expect(c[1].worldFacts?.[0]).toMatchObject({ predicate: "created_by", objectTitle: "Mock Artist" });
    expect(MOCK_LIBRARY.map((m) => m.id)).toEqual([...new Set(MOCK_LIBRARY.map((m) => m.id))]);
  });
  it("is unsupported unless MOTIVE_MOCK_OAUTH=1 and points at the in-app authorize route", () => {
    delete process.env.MOTIVE_MOCK_OAUTH;
    expect(mock.status()).toBe("unsupported");
    process.env.MOTIVE_MOCK_OAUTH = "1";
    expect(mock.status()).toBe("ready");
    const u = new URL(mock.authorizeUrl!("st", "ver", "http://localhost:3132/api/connect/mock/callback"));
    expect(u.origin + u.pathname).toBe("http://localhost:3132/api/connect/mock/authorize");
    expect(u.searchParams.get("code_challenge")).toBeTruthy();
  });
});
