import { describe, it, expect } from "vitest";
import { isBulk, keepWeight, keptAt, tempered } from "./provenance";
import { portrait, type Thing } from "./mirror";
import { stateSeeds } from "./today";

const NOW = new Date("2026-11-14T09:00:00Z");
const imported = "2026-11-14T08:00:00Z";

describe("keptAt", () => {
  it("is the day the person kept it, not the day it was imported", () => {
    expect(keptAt({ createdAt: imported, attributes: { addedAt: "2019-11-15T04:49:49Z" } }).getUTCFullYear()).toBe(2019);
    expect(keptAt({ createdAt: imported, attributes: { watchedDate: "2023-05-01" } }).getUTCFullYear()).toBe(2023);
    expect(keptAt({ createdAt: imported, attributes: { addedAt: "not a date" } }).toISOString()).toBe(new Date(imported).toISOString());
    expect(keptAt({ createdAt: imported, attributes: {} }).toISOString()).toBe(new Date(imported).toISOString());
  });
});

describe("keepWeight", () => {
  it("weighs a thing by what keeping it says", () => {
    const hand = keepWeight({ createdAt: imported, attributes: { text: "typed in" } });
    const liked = keepWeight({ createdAt: imported, attributes: { playlist: "Liked videos", playlistId: "LL", addedAt: imported } });
    const named = keepWeight({ createdAt: imported, attributes: { playlist: "Inspire", playlists: ["Inspire"], addedAt: imported } });
    const later = keepWeight({ createdAt: imported, attributes: { playlist: "나중에 볼 영상", playlists: ["나중에 볼 영상"], addedAt: imported } });
    expect(hand).toBe(1);
    expect(liked).toBeGreaterThan(named);
    expect(named).toBeGreaterThan(later);
    expect(later).toBeLessThan(0.2);
    // on a pile and also liked: the like is what counts
    expect(keepWeight({ createdAt: imported, attributes: { liked: true, playlists: ["Watch later"], playlist: "Watch later" } })).toBe(liked);
  });
  it("knows what arrived in bulk", () => {
    expect(isBulk({ createdAt: imported, attributes: { playlist: "x" } })).toBe(true);
    expect(isBulk({ createdAt: imported, attributes: { text: "typed in" } })).toBe(false);
  });
});

describe("a connected account cannot become the whole portrait", () => {
  const video = (i: number): Thing => ({ id: `v${i}`, kind: "video", title: `v${i}`, weight: 0.7, bulk: true, createdAt: new Date(imported) });
  const film = (i: number): Thing => ({ id: `f${i}`, kind: "film", title: `f${i}`, createdAt: new Date(imported) });
  it("counts bulk with diminishing returns", () => {
    expect(tempered(1)).toBe(1);
    expect(tempered(400)).toBeLessThan(40);
    const p = portrait([...Array.from({ length: 300 }, (_, i) => video(i)), ...Array.from({ length: 12 }, (_, i) => film(i))], []);
    expect(p.total).toBe(312);
    // by raw count films would be 4% of the portrait; kept by hand, they hold their ground
    expect(p.kinds.get("film")!).toBeGreaterThan(0.25);
    expect(p.kinds.get("video")!).toBeLessThan(0.75);
    expect([...p.kinds.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it("leaves an archive kept by hand exactly as it is", () => {
    const p = portrait([...Array.from({ length: 6 }, (_, i) => film(i)), { id: "m", kind: "music", title: "m" }, { id: "n", kind: "music", title: "n" }], []);
    expect(p.kinds.get("film")).toBeCloseTo(0.75);
  });
});

describe("the present state after an import", () => {
  it("is what the person did lately, not everything that was imported today", () => {
    const things: Thing[] = [
      { id: "old-like", kind: "video", title: "old", weight: 0.7, bulk: true, createdAt: new Date("2021-10-14T02:35:50Z") },
      { id: "new-like", kind: "video", title: "new", weight: 0.7, bulk: true, createdAt: new Date("2026-11-10T02:35:50Z") },
      { id: "pile", kind: "video", title: "pile", weight: 0.1, bulk: true, createdAt: new Date("2026-11-12T02:35:50Z") },
      { id: "hand", kind: "film", title: "hand", createdAt: new Date("2026-11-13T02:35:50Z") },
    ];
    const s = stateSeeds(things, [], portrait(things, []), NOW);
    expect([...s.keys()].sort()).toEqual(["hand", "new-like"]);
    expect(s.get("hand")!).toBeGreaterThan(s.get("new-like")!);
  });
});
