import { describe, it, expect } from "vitest";
import { features, rankForTaste, seriesOf, type Ranked, type Voter } from "./taste-rank";
import { evaluate, mean } from "../sim/evaluate";
import { makeWorld } from "../sim/world";
import { tasteRank, wallAfter, wallBefore } from "../sim/rankers";
import { mixByTaste, catalogTile } from "../palette";
import type { EntityCandidate } from "../providers/types";

const NOW = new Date("2026-12-02T00:00:00Z");
const work = (id: string, tags: string[], attributes: Record<string, unknown> = {}, kind = "music"): Ranked => ({ id, title: id, kind, tags, attributes });
const kept = (id: string, tags: string[], weight = 1, attributes: Record<string, unknown> = {}, kind = "music"): Voter => ({ ...work(id, tags, attributes, kind), weight, keptAt: NOW });
const ids = (list: Ranked[]) => list.map((x) => x.id);

describe("features", () => {
  it("reads words and makers wherever a provider wrote them, and ignores hashtags", () => {
    expect(features(work("a", ["Jazz", "#shorts"], { channel: "Blue Note", genres: ["Hard Bop"], directors: ["Wong Kar-wai"] })).sort()).toEqual(["by:blue note", "by:wong kar-wai", "hard bop", "jazz"]);
  });
});

describe("rankForTaste", () => {
  const pool = [work("jazz", ["jazz"]), work("metal", ["metal"]), work("bare", []), work("pile", ["unboxing"])];
  it("puts what the person's own things speak for first", () => {
    expect(ids(rankForTaste([kept("k", ["jazz"])], pool, { now: NOW }))[0]).toBe("jazz");
  });
  it("hears imported likes, and hears a save-for-later pile far less", () => {
    const voters = [kept("liked", ["jazz"], 0.7), ...Array.from({ length: 5 }, (_, i) => kept("later" + i, ["unboxing"], 0.1))];
    const order = ids(rankForTaste(voters, pool, { now: NOW }));
    expect(order.indexOf("jazz")).toBeLessThan(order.indexOf("pile"));
  });
  it("matches by maker even when there is no tag at all", () => {
    const order = rankForTaste([kept("k", [], 1, { channel: "Blue Note" })], [work("other", [], { channel: "Else" }), work("same", [], { channel: "Blue Note" })], { now: NOW });
    expect(order[0].id).toBe("same");
  });
  it("spreads the first places over the person's interests instead of repeating the largest one", () => {
    const voters = [...Array.from({ length: 14 }, (_, i) => kept("j" + i, ["jazz"])), ...Array.from({ length: 4 }, (_, i) => kept("c" + i, ["concrete"]))];
    const many = [...Array.from({ length: 12 }, (_, i) => work("J" + i, ["jazz"])), ...Array.from({ length: 3 }, (_, i) => work("C" + i, ["concrete"]))];
    const top = ids(rankForTaste(voters, many, { now: NOW })).slice(0, 8);
    expect(top.some((id) => id!.startsWith("C"))).toBe(true);
    expect(top.filter((id) => id!.startsWith("J")).length).toBeGreaterThanOrEqual(5);
  });
  it("lowers what resembles a refusal", () => {
    const voters = [kept("a", ["jazz"]), kept("b", ["metal"])];
    const order = ids(rankForTaste(voters, pool, { now: NOW, declined: [work("no", ["metal"])] }));
    expect(order.indexOf("jazz")).toBeLessThan(order.indexOf("metal"));
  });
  it("keeps the unseen side under its ceiling, gives none when it is zero, and never offers what was turned away from", () => {
    const voters = [kept("k", ["jazz"])];
    const many = [...Array.from({ length: 30 }, (_, i) => work("J" + i, ["jazz"])), ...Array.from({ length: 30 }, (_, i) => work("X" + i, ["x" + i])), work("no", ["metal"])];
    const strange = (share: number) => ids(rankForTaste(voters, many, { now: NOW, places: 20, unseen: share, declined: [work("d", ["metal"])] })).slice(0, 20).filter((id) => !id!.startsWith("J"));
    expect(strange(0)).toHaveLength(0);
    expect(strange(0.15)).toHaveLength(3);
    expect(strange(0.9).length).toBeLessThanOrEqual(8);
    expect(strange(0.4)).not.toContain("no");
  });
  it("is the same for the same seed and loses nothing", () => {
    const a = ids(rankForTaste([kept("k", ["jazz"])], pool, { now: NOW, seed: 5 }));
    expect(ids(rankForTaste([kept("k", ["jazz"])], pool, { now: NOW, seed: 5 }))).toEqual(a);
    expect([...a].sort()).toEqual(["bare", "jazz", "metal", "pile"]);
  });
  it("answers for a person with nothing kept", () => {
    expect(rankForTaste([], pool, { unseen: 0.2 })).toHaveLength(4);
  });
});

describe("one series or one maker cannot fill the wall", () => {
  const shot = (n: string, by = "Schorle", title = "Quartet at the INNtöne festival 2024 " + n): Ranked => ({ id: title, title, subtitle: by, kind: "image", tags: ["jazz"], attributes: {} });
  it("reads numbered shots as one series", () => {
    expect(seriesOf(shot("03"))).toBe(seriesOf(shot("13")));
    expect(seriesOf(shot("", "x", "Barbican Estate (3)"))).toBe(seriesOf(shot("", "x", "Barbican Estate (7)")));
    expect(seriesOf(shot("", "x", "Blade Runner 2049"))).not.toBe(seriesOf(shot("", "x", "Blade Runner")) + "x");
  });
  it("shows one of a series and at most two by one photographer up front", () => {
    const many = [...["01", "02", "03", "04", "07", "08", "10", "13"].map((n) => shot(n)), shot("", "Schorle", "A different hall at night"), shot("", "Schorle", "The empty stage"), ...Array.from({ length: 10 }, (_, i) => shot("", "someone " + i, "Other view " + "abcdefghij"[i]))];
    const top = rankForTaste([kept("k", ["jazz"])], many, { now: NOW, places: 8 }).slice(0, 8);
    expect(top.filter((t) => t.title.startsWith("Quartet"))).toHaveLength(1);
    expect(top.filter((t) => t.subtitle === "Schorle").length).toBeLessThanOrEqual(2);
    expect(rankForTaste([kept("k", ["jazz"])], many, { now: NOW, places: 8 })).toHaveLength(many.length);
  });
});

describe("mixByTaste", () => {
  const tile = (title: string, kind: string) => catalogTile({ kind, title, attributes: {}, externalIds: { x: title }, provider: "sim", confidence: 1 } as unknown as EntityCandidate);
  it("gives each medium turns in the person's proportion, with a floor for the others, keeping order inside a medium", () => {
    const items = [...Array.from({ length: 20 }, (_, i) => tile("m" + i, "music")), ...Array.from({ length: 20 }, (_, i) => tile("p" + i, "image"))];
    const out = mixByTaste(items, Array(10).fill("music")).slice(0, 12).map((t) => t.candidate.title);
    const music = out.filter((t) => t.startsWith("m"));
    expect(music.length).toBeGreaterThanOrEqual(8);
    expect(music.length).toBeLessThan(12);
    expect(music).toEqual(music.map((_, i) => "m" + i));
  });
});

// the claim the constants rest on, kept as a test: on synthetic people nobody tuned on
describe("on synthetic people", () => {
  const world = makeWorld({ seed: 77001 });
  const people = Array.from({ length: 300 }, (_, i) => world.person(i));
  it("the home wall is clearly closer to the person than it was, and mirrors their proportions better", () => {
    const before = mean(people.map((p, i) => evaluate(p, wallBefore(p, i + 7))));
    const after = mean(people.map((p, i) => evaluate(p, wallAfter(p, i + 7))));
    expect(after.ndcg).toBeGreaterThan(before.ndcg + 0.08);
    expect(after.coverage).toBeGreaterThan(before.coverage);
    expect(after.drift).toBeLessThan(before.drift);
  });
  it("is not moved by how often anything was looked at: there is no input for it", () => {
    const p = people[1];
    const a = tasteRank(p, 3).map((w) => w.id);
    const watched = { ...p, archive: p.archive.map((w) => ({ ...w, attributes: { ...w.attributes, views: 500, lastOpenedAt: "2026-12-01T00:00:00Z" } })) };
    expect(tasteRank(watched, 3).map((w) => w.id)).toEqual(a);
  });
});
