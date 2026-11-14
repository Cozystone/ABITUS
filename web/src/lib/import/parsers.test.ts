import { describe, it, expect } from "vitest";
import { parseBookmarks, parseLetterboxd, parseSpotify, parseList } from "./parsers";
import { parseCsv } from "./csv";

const BOOKMARKS = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
  <DT><H3 ADD_DATE="1700000000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
  <DL><p>
    <DT><H3 ADD_DATE="1700000000">Architecture</H3>
    <DL><p>
      <DT><A HREF="https://www.barbican.org.uk/" ADD_DATE="1700000100">Barbican Centre &amp; Estate</A>
      <DT><A HREF="https://www.barbican.org.uk/" ADD_DATE="1700000200">Barbican again (duplicate)</A>
    </DL><p>
    <DT><A HREF="https://www.are.na/" ADD_DATE="1700000300">Are.na</A>
    <DT><A HREF="javascript:void(0)" ADD_DATE="1700000400">bookmarklet</A>
  </DL><p>
</DL><p>`;

describe("parseBookmarks", () => {
  it("reads links with folders as tags, decodes entities, drops duplicates and non-http links", () => {
    const r = parseBookmarks(BOOKMARKS);
    expect(r.candidates.map((c) => c.title)).toEqual(["Barbican Centre & Estate", "Are.na"]);
    expect(r.candidates[0].tags).toEqual(["Architecture"]);
    expect(r.candidates[0].externalIds.url).toBe("https://www.barbican.org.uk/");
    expect(r.candidates[0].attributes.addedAt).toBe("2023-11-14T22:15:00.000Z");
    expect(r.candidates[1].tags).toEqual([]);
    expect(r.skipped).toBe(2);
    for (const c of r.candidates) expect(c.provider).toBe("import:bookmarks");
  });
});

describe("parseLetterboxd", () => {
  it("reads an export watched.csv", () => {
    const csv = `Date,Name,Year,Letterboxd URI\n2024-01-02,In the Mood for Love,2000,https://boxd.it/2a1y\n2024-01-03,"Paris, Texas",1984,https://boxd.it/29Ak\n2024-01-03,"Paris, Texas",1984,https://boxd.it/29Ak\n`;
    const r = parseLetterboxd(csv);
    expect(r.candidates).toHaveLength(2);
    expect(r.candidates[1]).toMatchObject({ kind: "film", title: "Paris, Texas", year: 1984, externalIds: { letterboxd: "https://boxd.it/29Ak" } });
    expect(r.skipped).toBe(1);
  });
  it("reads the documented import format with ratings, directors and tmdb ids", () => {
    const csv = `Title,Year,Directors,Rating10,WatchedDate,tmdbID,Tags\nStalker,1979,Andrei Tarkovsky,9,2023-05-01,1398,"slow, sci-fi"\n`;
    const r = parseLetterboxd(csv);
    const c = r.candidates[0];
    expect(c.attributes.rating).toBe(4.5);
    expect(c.attributes.watchedDate).toBe("2023-05-01");
    expect(c.externalIds.tmdb).toBe("1398");
    expect(c.worldFacts).toEqual([{ predicate: "directed_by", objectTitle: "Andrei Tarkovsky", objectKind: "person" }]);
    expect(c.tags).toEqual(["slow", "sci-fi"]);
  });
  it("rejects a CSV without a title column", () => {
    const r = parseLetterboxd("a,b\n1,2\n");
    expect(r.candidates).toHaveLength(0);
    expect(r.notes[0]).toMatch(/Letterboxd/);
  });
});

describe("parseSpotify", () => {
  it("reads a YourLibrary.json with tracks, albums and artists", () => {
    const json = JSON.stringify({
      tracks: [
        { artist: "Alice Coltrane", album: "Journey in Satchidananda", track: "Shiva-Loka", uri: "spotify:track:1" },
        { artist: "Alice Coltrane", album: "Journey in Satchidananda", track: "Shiva-Loka", uri: "spotify:track:1" },
      ],
      albums: [{ artist: "Miles Davis", album: "Kind of Blue", uri: "spotify:album:2" }],
      artists: [{ name: "Ryuichi Sakamoto", uri: "spotify:artist:3" }],
      shows: [],
    });
    const r = parseSpotify(json, "YourLibrary.json");
    expect(r.candidates.map((c) => [c.kind, c.title])).toEqual([
      ["music", "Shiva-Loka"],
      ["album", "Kind of Blue"],
      ["artist", "Ryuichi Sakamoto"],
    ]);
    expect(r.candidates[0].worldFacts?.[0]).toEqual({ predicate: "performed_by", objectTitle: "Alice Coltrane", objectKind: "artist" });
    expect(r.skipped).toBe(1);
  });
  it("reads a Playlist1.json", () => {
    const json = JSON.stringify({ playlists: [{ name: "night drive", items: [{ track: { trackName: "Blue in Green", artistName: "Miles Davis", albumName: "Kind of Blue", trackUri: "spotify:track:9" } }] }] });
    const r = parseSpotify(json, "Playlist1.json");
    expect(r.candidates[0]).toMatchObject({ kind: "music", title: "Blue in Green", tags: ["night drive"], externalIds: { spotify: "spotify:track:9" } });
  });
  it("explains an unrelated JSON file", () => {
    const r = parseSpotify("{}", "Userdata.json");
    expect(r.candidates).toHaveLength(0);
    expect(r.notes[0]).toMatch(/YourLibrary/);
  });
});

describe("parseList", () => {
  it("reads lines with optional kind prefixes, years and urls", () => {
    const r = parseList("- film: Chungking Express (1994)\n영화: 화양연화 (2000)\nhttps://cosmos.so\nBraun SK 4\n\nBraun SK 4\n");
    expect(r.candidates.map((c) => [c.kind, c.title, c.year ?? null])).toEqual([
      ["film", "Chungking Express", 1994],
      ["film", "화양연화", 2000],
      ["url", "https://cosmos.so", null],
      ["object", "Braun SK 4", null],
    ]);
    expect(r.skipped).toBe(1);
  });
  it("reads a generic CSV with kind and year columns", () => {
    const r = parseList("title,kind,year\nStalker,movie,1979\nKind of Blue,album,1959\n");
    expect(r.candidates.map((c) => [c.kind, c.title, c.year])).toEqual([
      ["film", "Stalker", 1979],
      ["album", "Kind of Blue", 1959],
    ]);
  });
});

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
    ]);
  });
});

describe("parseYoutubeHistory", () => {
  const now = new Date("2026-11-14T00:00:00Z");
  const watch = (id: string, title: string, time: string, extra: object = {}) => ({ header: "YouTube", title: `Watched ${title}`, titleUrl: `https://www.youtube.com/watch?v=${id}`, subtitles: [{ name: "Some Channel", url: "https://www.youtube.com/channel/UC123" }], time, ...extra });
  it("makes one item per video with its watch count and dates; drops ads, removed videos and old one-offs", async () => {
    const { parseYoutubeHistory } = await import("./parsers");
    const r = parseYoutubeHistory(
      JSON.stringify([
        watch("aaaaaaaaaaa", "A talk", "2026-11-10T10:00:00Z"),
        watch("aaaaaaaaaaa", "A talk", "2026-10-01T10:00:00Z"),
        watch("bbbbbbbbbbb", "An old one-off", "2022-01-01T10:00:00Z"),
        watch("ccccccccccc", "An old favourite", "2022-01-01T10:00:00Z"),
        watch("ccccccccccc", "An old favourite", "2022-03-01T10:00:00Z"),
        watch("ddddddddddd", "An ad", "2026-11-01T10:00:00Z", { details: [{ name: "From Google Ads" }] }),
        { header: "YouTube", title: "Watched a video that has been removed", time: "2026-11-02T10:00:00Z" },
        { header: "YouTube Music", title: "노래 을(를) 시청했습니다", titleUrl: "https://music.youtube.com/watch?v=eeeeeeeeeee", time: "2026-11-12T10:00:00Z" },
      ]),
      "watch-history.json",
      { now },
    );
    expect(r.candidates.map((c) => c.title)).toEqual(["노래", "A talk", "An old favourite"]);
    expect(r.candidates[1]).toMatchObject({ kind: "video", subtitle: "Some Channel", externalIds: { youtube: "aaaaaaaaaaa" }, attributes: { history: true, watchCount: 2, firstWatchedAt: "2026-10-01T10:00:00Z", watchedDate: "2026-11-10T10:00:00Z", channelId: "UC123" } });
    expect(r.candidates[0].kind).toBe("music");
    expect(r.skipped).toBe(2);
    expect(r.notes.join(" ")).toMatch(/left out/);
  });
  it("says what to do when the file is not JSON", async () => {
    const { parseYoutubeHistory } = await import("./parsers");
    expect(parseYoutubeHistory("<html>", "watch-history.html").notes[0]).toMatch(/JSON/);
  });
});
