/**
 * Import parsers: user-export files → EntityCandidate[] (pure, unit-tested). Each parser is best-effort and tolerant:
 * unknown columns are ignored, broken rows are skipped and counted. Formats:
 *  - bookmarks: Netscape bookmark HTML (Chrome / Firefox / Safari / Edge export)
 *  - letterboxd: export CSVs (watched / diary / ratings / watchlist) or the import format (Title, Year, Directors, Rating…)
 *    documented at letterboxd.com/about/importing
 *  - spotify: "Download your data" account package JSON (YourLibrary.json, Playlist*.json); shapes observed in community
 *    exports, not formally documented by Spotify — fields are read defensively
 *  - list: a plain text list (one item per line, optional "kind: title (year)") or a generic CSV with title/year/kind columns
 */
import type { EntityCandidate } from "@/lib/providers/types";
import type { EntityKind } from "@/lib/db/schema";
import { ENTITY_KINDS } from "@/lib/db/schema";
import { csvRecords } from "./csv";

export type ImportSource = "bookmarks" | "letterboxd" | "spotify" | "youtube-history" | "list";
export const IMPORT_SOURCES: ImportSource[] = ["bookmarks", "letterboxd", "spotify", "youtube-history", "list"];

export interface ParseResult {
  source: ImportSource;
  candidates: EntityCandidate[];
  skipped: number;
  notes: string[];
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));

/** Netscape bookmark file: nested <DL> with <H3> folders and <A HREF> links. Folder path becomes tags. */
export function parseBookmarks(html: string): ParseResult {
  const candidates: EntityCandidate[] = [];
  const folders: string[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  const tokens = html.match(/<H3[^>]*>[\s\S]*?<\/H3>|<\/DL>|<A\s[^>]*HREF="[^"]*"[^>]*>[\s\S]*?<\/A>/gi) ?? [];
  for (const t of tokens) {
    if (/^<H3/i.test(t)) {
      folders.push(decode(t.replace(/<[^>]+>/g, "").trim()));
      continue;
    }
    if (/^<\/DL>/i.test(t)) {
      folders.pop();
      continue;
    }
    const href = /HREF="([^"]*)"/i.exec(t)?.[1];
    const title = decode(t.replace(/<[^>]+>/g, "").trim());
    if (!href || !/^https?:\/\//i.test(href)) {
      skipped++;
      continue;
    }
    const url = decode(href);
    if (seen.has(url)) {
      skipped++;
      continue;
    }
    seen.add(url);
    const added = /ADD_DATE="(\d+)"/i.exec(t)?.[1];
    const tags = folders.filter((f) => f && !/^(bookmarks bar|bookmarks|other bookmarks|mobile bookmarks|북마크바?|기타 북마크)$/i.test(f)).slice(-3);
    candidates.push({
      kind: "url",
      title: title || url,
      externalIds: { url },
      attributes: { url, addedAt: added ? new Date(Number(added) * 1000).toISOString() : null, folder: folders.join(" / ") || null },
      tags,
      provider: "import:bookmarks",
      providerUrl: url,
      confidence: 0.9,
    });
  }
  return { source: "bookmarks", candidates, skipped, notes: [] };
}

/** Letterboxd CSV (export files or the documented import format). */
export function parseLetterboxd(csv: string): ParseResult {
  const { headers, records } = csvRecords(csv);
  const notes: string[] = [];
  let skipped = 0;
  const pick = (r: Record<string, string>, ...keys: string[]) => keys.map((k) => r[k]).find((v) => v && v.length) ?? "";
  if (!headers.some((h) => ["name", "title", "letterboxduri", "tmdbid", "imdbid"].includes(h))) {
    return { source: "letterboxd", candidates: [], skipped: records.length, notes: ["No Name/Title/LetterboxdURI column found — is this a Letterboxd CSV?"] };
  }
  const seen = new Set<string>();
  const candidates: EntityCandidate[] = [];
  for (const r of records) {
    const title = pick(r, "name", "title");
    if (!title) {
      skipped++;
      continue;
    }
    const year = Number(pick(r, "year")) || undefined;
    const uri = pick(r, "letterboxduri", "url");
    const key = uri || `${title.toLowerCase()}|${year ?? ""}`;
    if (seen.has(key)) {
      skipped++;
      continue;
    }
    seen.add(key);
    const externalIds: Record<string, string> = {};
    if (uri) externalIds.letterboxd = uri;
    if (r.tmdbid) externalIds.tmdb = r.tmdbid;
    if (r.imdbid) externalIds.imdb = r.imdbid;
    const rating = Number(pick(r, "rating")) || (Number(pick(r, "rating10")) ? Number(pick(r, "rating10")) / 2 : undefined);
    const watched = pick(r, "watcheddate", "date");
    const directors = pick(r, "directors");
    const attributes: Record<string, unknown> = { source: "letterboxd" };
    if (rating) attributes.rating = rating;
    if (watched) attributes.watchedDate = watched;
    if (r.rewatch) attributes.rewatch = /yes|true/i.test(r.rewatch);
    if (r.tags) attributes.tags = r.tags;
    if (r.review) attributes.review = r.review;
    candidates.push({
      kind: "film",
      title,
      year,
      subtitle: directors || undefined,
      externalIds,
      attributes,
      tags: r.tags ? r.tags.split(/[,;]/).map((t) => t.trim()).filter(Boolean).slice(0, 6) : [],
      provider: "import:letterboxd",
      providerUrl: uri || undefined,
      confidence: 0.9,
      worldFacts: directors ? directors.split(/,\s*/).slice(0, 3).map((d) => ({ predicate: "directed_by", objectTitle: d, objectKind: "person" as EntityKind })) : undefined,
    });
  }
  return { source: "letterboxd", candidates, skipped, notes };
}

type J = Record<string, unknown>;
const str = (o: J | undefined, ...keys: string[]) => {
  for (const k of keys) {
    const v = o?.[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

/** Spotify account-data JSON: library (tracks, albums, artists) and playlists. Accepts one file's JSON text. */
export function parseSpotify(json: string, fileName = ""): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { source: "spotify", candidates: [], skipped: 0, notes: [`${fileName || "file"}: not valid JSON`] };
  }
  const candidates: EntityCandidate[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const push = (c: EntityCandidate, key: string) => {
    if (seen.has(key)) {
      skipped++;
      return;
    }
    seen.add(key);
    candidates.push(c);
  };
  const root = (data ?? {}) as J;
  const tracks = (Array.isArray(root.tracks) ? root.tracks : []) as J[];
  const albums = (Array.isArray(root.albums) ? root.albums : []) as J[];
  const artists = (Array.isArray(root.artists) ? root.artists : []) as J[];
  for (const t of tracks) {
    const title = str(t, "track", "trackName", "name");
    const artist = str(t, "artist", "artistName");
    const album = str(t, "album", "albumName");
    const uri = str(t, "uri", "trackUri");
    if (!title) {
      skipped++;
      continue;
    }
    push(
      {
        kind: "music",
        title,
        subtitle: artist || undefined,
        externalIds: uri ? { spotify: uri } : {},
        attributes: { artist: artist || null, album: album || null, source: "spotify-library" },
        provider: "import:spotify",
        confidence: 0.9,
        worldFacts: artist ? [{ predicate: "performed_by", objectTitle: artist, objectKind: "artist" }] : undefined,
      },
      uri || `track|${title.toLowerCase()}|${artist.toLowerCase()}`,
    );
  }
  for (const a of albums) {
    const title = str(a, "album", "albumName", "name");
    const artist = str(a, "artist", "artistName");
    const uri = str(a, "uri", "albumUri");
    if (!title) {
      skipped++;
      continue;
    }
    push(
      {
        kind: "album",
        title,
        subtitle: artist || undefined,
        externalIds: uri ? { spotify: uri } : {},
        attributes: { artist: artist || null, source: "spotify-library" },
        provider: "import:spotify",
        confidence: 0.9,
        worldFacts: artist ? [{ predicate: "performed_by", objectTitle: artist, objectKind: "artist" }] : undefined,
      },
      uri || `album|${title.toLowerCase()}|${artist.toLowerCase()}`,
    );
  }
  for (const a of artists) {
    const name = str(a, "name", "artist", "artistName");
    const uri = str(a, "uri", "artistUri");
    if (!name) {
      skipped++;
      continue;
    }
    push({ kind: "artist", title: name, externalIds: uri ? { spotify: uri } : {}, attributes: { source: "spotify-library" }, provider: "import:spotify", confidence: 0.9 }, uri || `artist|${name.toLowerCase()}`);
  }
  const playlists = (Array.isArray(root.playlists) ? root.playlists : []) as J[];
  for (const p of playlists) {
    const name = str(p, "name");
    const items = (Array.isArray(p.items) ? p.items : []) as J[];
    for (const it of items) {
      const tr = (it.track ?? it) as J;
      const title = str(tr, "trackName", "track", "name");
      const artist = str(tr, "artistName", "artist");
      const album = str(tr, "albumName", "album");
      const uri = str(tr, "trackUri", "uri");
      if (!title) {
        skipped++;
        continue;
      }
      push(
        {
          kind: "music",
          title,
          subtitle: artist || undefined,
          externalIds: uri ? { spotify: uri } : {},
          attributes: { artist: artist || null, album: album || null, playlist: name || null, source: "spotify-playlist" },
          tags: name ? [name] : [],
          provider: "import:spotify",
          confidence: 0.85,
          worldFacts: artist ? [{ predicate: "performed_by", objectTitle: artist, objectKind: "artist" }] : undefined,
        },
        uri || `track|${title.toLowerCase()}|${artist.toLowerCase()}`,
      );
    }
  }
  const notes = candidates.length ? [] : [`${fileName || "file"}: no tracks, albums, artists or playlists found (expected YourLibrary.json or Playlist*.json)`];
  return { source: "spotify", candidates, skipped, notes };
}

const KIND_ALIASES: Record<string, EntityKind> = {
  movie: "film",
  movies: "film",
  films: "film",
  song: "music",
  songs: "music",
  track: "music",
  tracks: "music",
  albums: "album",
  record: "album",
  book: "text",
  books: "text",
  quote: "text",
  link: "url",
  links: "url",
  website: "url",
  places: "place",
  people: "person",
  objects: "object",
  artists: "artist",
  영화: "film",
  음악: "music",
  앨범: "album",
  책: "text",
  장소: "place",
  사람: "person",
  물건: "object",
};

function kindOf(s: string): EntityKind | null {
  const k = s.trim().toLowerCase();
  if ((ENTITY_KINDS as readonly string[]).includes(k)) return k as EntityKind;
  return KIND_ALIASES[k] ?? null;
}

/** Plain list (one per line) or generic CSV with title / year / kind / note columns. Default kind: object. */
export function parseList(text: string, defaultKind: EntityKind = "object"): ParseResult {
  const candidates: EntityCandidate[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const add = (kind: EntityKind, title: string, year?: number, extra: Record<string, unknown> = {}) => {
    const t = title.trim().replace(/\s+/g, " ");
    if (!t) return void skipped++;
    const key = `${kind}|${t.toLowerCase()}|${year ?? ""}`;
    if (seen.has(key)) return void skipped++;
    seen.add(key);
    if (/^https?:\/\//i.test(t)) {
      candidates.push({ kind: "url", title: t, externalIds: { url: t }, attributes: { url: t }, provider: "import:list", providerUrl: t, confidence: 0.9 });
      return;
    }
    candidates.push({ kind, title: t, year, externalIds: {}, attributes: { source: "list", ...extra }, provider: "import:list", confidence: 0.6 });
  };
  const firstLine = text.split(/\r?\n/)[0] ?? "";
  const looksCsv = firstLine.includes(",") && /title|name|kind|type|year/i.test(firstLine);
  if (looksCsv) {
    const { records } = csvRecords(text);
    for (const r of records) {
      const title = r.title || r.name || "";
      const kind = kindOf(r.kind || r.type || "") ?? defaultKind;
      const year = Number(r.year) || undefined;
      add(kind, title, year, r.note ? { note: r.note } : {});
    }
    return { source: "list", candidates, skipped, notes: [] };
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
    if (!line) continue;
    const m = /^([^:]{1,20}):\s*(.+)$/.exec(line);
    let kind = defaultKind;
    let rest = line;
    if (m && kindOf(m[1])) {
      kind = kindOf(m[1])!;
      rest = m[2];
    }
    const y = /\((\d{4})\)\s*$/.exec(rest);
    add(kind, y ? rest.slice(0, y.index) : rest, y ? Number(y[1]) : undefined);
  }
  return { source: "list", candidates, skipped, notes: [] };
}

interface TakeoutWatch {
  header?: string;
  title?: string;
  titleUrl?: string;
  subtitles?: { name?: string; url?: string }[];
  time?: string;
  details?: { name?: string }[];
}

/**
 * Google Takeout "watch-history.json" (YouTube and YouTube Music → history → format JSON). The YouTube API does not
 * expose what was watched, so the export file is the only way in. One candidate per video: how many times it was
 * watched and when, first and last. Ads and removed videos are dropped. Kept: everything watched in the last
 * `recentDays`, and anything watched more than once; the newest `max` of those.
 */
export function parseYoutubeHistory(json: string, fileName = "", opts: { now?: Date; recentDays?: number; max?: number } = {}): ParseResult {
  const source = "youtube-history" as const;
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { source, candidates: [], skipped: 0, notes: [`${fileName || "file"}: not valid JSON (in Takeout, set the history format to JSON)`] };
  }
  if (!Array.isArray(data)) return { source, candidates: [], skipped: 0, notes: [`${fileName || "file"}: not a watch history list`] };
  const now = opts.now ?? new Date();
  const since = now.getTime() - (opts.recentDays ?? 365) * 864e5;
  const max = opts.max ?? 1500;
  const byId = new Map<string, { id: string; title: string; channel: string | null; channelUrl: string | null; music: boolean; count: number; first: string; last: string }>();
  let skipped = 0;
  for (const raw of data as TakeoutWatch[]) {
    const id = /[?&]v=([\w-]{6,})/.exec(raw.titleUrl ?? "")?.[1];
    if (!id || !raw.time || (raw.details ?? []).some((d) => /ads/i.test(d.name ?? ""))) {
      skipped++;
      continue;
    }
    const title = (raw.title ?? "")
      .replace(/^Watched\s+/, "")
      .replace(/\s*을\(를\) 시청했습니다\.?$/, "")
      .replace(/\s*시청함$/, "")
      .trim();
    if (!title || /^https?:\/\//.test(title)) {
      skipped++;
      continue;
    }
    const prev = byId.get(id);
    if (prev) {
      prev.count++;
      if (raw.time < prev.first) prev.first = raw.time;
      if (raw.time > prev.last) prev.last = raw.time;
    } else byId.set(id, { id, title, channel: raw.subtitles?.[0]?.name ?? null, channelUrl: raw.subtitles?.[0]?.url ?? null, music: raw.header === "YouTube Music", count: 1, first: raw.time, last: raw.time });
  }
  const all = [...byId.values()];
  const kept = all.filter((v) => v.count > 1 || new Date(v.last).getTime() >= since).sort((a, b) => (a.last < b.last ? 1 : -1));
  const candidates: EntityCandidate[] = kept.slice(0, max).map((v) => ({
    kind: v.music ? ("music" as const) : ("video" as const),
    title: v.title,
    subtitle: v.channel ?? undefined,
    externalIds: { youtube: v.id },
    attributes: {
      channel: v.channel,
      channelId: /\/channel\/([\w-]+)/.exec(v.channelUrl ?? "")?.[1] ?? null,
      history: true,
      watchCount: v.count,
      firstWatchedAt: v.first,
      watchedDate: v.last,
    },
    tags: [],
    coverUrl: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    provider: "import:youtube-history",
    providerUrl: `https://www.youtube.com/watch?v=${v.id}`,
    confidence: 0.9,
  }));
  const notes: string[] = [];
  if (all.length > kept.length) notes.push(`${all.length - kept.length} videos watched once, more than a year ago, were left out.`);
  if (kept.length > max) notes.push(`Only the ${max} most recently watched of ${kept.length} videos are imported.`);
  return { source, candidates, skipped, notes };
}

/** Pick the parser by declared source; `fileName` only helps messages and Spotify multi-file packages. */
export function parseImport(source: ImportSource, text: string, fileName = ""): ParseResult {
  switch (source) {
    case "bookmarks":
      return parseBookmarks(text);
    case "letterboxd":
      return parseLetterboxd(text);
    case "spotify":
      return parseSpotify(text, fileName);
    case "youtube-history":
      return parseYoutubeHistory(text, fileName);
    case "list":
      return parseList(text);
  }
}
