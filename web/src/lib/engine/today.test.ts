import { describe, it, expect } from "vitest";
import { portrait, type Signal, type Thing } from "./mirror";
import { bridges, buildGraph, type RRelation, type RThing } from "./resonance";
import { composeToday, stateSeeds } from "./today";

const NOW = new Date("2026-11-14T09:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 864e5);
const t = (id: string, kind: string, tags: string[] = [], created = 60): Thing => ({ id, kind, title: id, tags, createdAt: days(created) });
const fact = (id: string): RThing => ({ id, isFact: true });
const world = (from: string, to: string): RRelation => ({ from, to, layer: "world", status: "accepted" });
const mine = (from: string, to: string): RRelation => ({ from, to, layer: "personal", status: "accepted" });

// 12 films (two directors), 6 records, 2 places; one film and one record were kept this week
const THINGS: Thing[] = [
  ...Array.from({ length: 12 }, (_, i) => t(`f${i}`, "film", [], i === 0 ? 2 : 40 + i)),
  ...Array.from({ length: 6 }, (_, i) => t(`m${i}`, "music", [], i === 0 ? 3 : 50 + i)),
  t("p0", "place", [], 200),
  t("p1", "place", [], 210),
];
const RELS: RRelation[] = [
  ...[0, 1, 2, 3, 4, 5].map((i) => world(`f${i}`, "dirA")),
  ...[6, 7, 8, 9, 10, 11].map((i) => world(`f${i}`, "dirB")),
  ...[0, 1, 2].map((i) => world(`m${i}`, "label")),
  ...[3, 4, 5].map((i) => world(`m${i}`, "other-label")),
  mine("m0", "f3"),
];
const graph = () => buildGraph([...THINGS, fact("dirA"), fact("dirB"), fact("label"), fact("other-label")], RELS);
const compose = (signals: Signal[] = [], now = NOW, things = THINGS) => composeToday({ things, graph: graph(), portrait: portrait(things, signals), signals, now, salt: "ws" });

describe("stateSeeds", () => {
  it("is what the person kept and said lately, flat inside the window", () => {
    const said: Signal[] = [{ entityId: "f9", kind: "liked", at: days(1) }, { entityId: "f8", kind: "liked", at: days(40) }, { entityId: "f7", kind: "seen", at: days(1) }];
    const s = stateSeeds(THINGS, said, portrait(THINGS, said), NOW);
    expect([...s.keys()].sort()).toEqual(["f0", "f9", "m0"]);
    expect(s.get("f0")).toBe(s.get("m0")); // kept 2 days ago is not worth more than kept 3 days ago
    expect(s.get("f9")).toBeGreaterThan(s.get("f0")!); // saying weighs more than keeping
  });
  it("has no input for attention: being looked at any number of times seeds nothing", () => {
    const looked: Signal[] = Array.from({ length: 500 }, () => ({ entityId: "f5", kind: "seen" as const, at: days(1) }));
    expect(stateSeeds(THINGS, looked, portrait(THINGS, looked), NOW).has("f5")).toBe(false);
  });
});

describe("bridges", () => {
  it("finds the thing that alone holds two parts together, and nothing else", () => {
    const things = ["a1", "a2", "a3", "x", "b1", "b2", "b3"].map((id) => ({ id }));
    const rels = [mine("a1", "a2"), mine("a2", "a3"), mine("a1", "a3"), mine("a3", "x"), mine("x", "b1"), mine("b1", "b2"), mine("b2", "b3"), mine("b1", "b3")];
    expect([...bridges(buildGraph(things, rels), { minSide: 3 })]).toEqual(["x"]);
    // a second path between the parts: x is no longer the only way
    expect(bridges(buildGraph(things, [...rels, mine("a1", "b3")]), { minSide: 3 }).size).toBe(0);
  });
  it("does not count an unreviewed guess as a path", () => {
    const things = ["a1", "a2", "a3", "x", "b1", "b2", "b3"].map((id) => ({ id }));
    const rels: RRelation[] = [mine("a1", "a2"), mine("a2", "a3"), mine("a3", "x"), mine("x", "b1"), mine("b1", "b2"), mine("b2", "b3"), { from: "a1", to: "b3", layer: "interpretation", status: "proposed" }];
    expect(bridges(buildGraph(things, rels), { minSide: 3 }).has("x")).toBe(true);
  });
});

describe("composeToday", () => {
  it("is finite, comes only from the archive, and never shows the seeds back", () => {
    const picks = compose();
    expect(picks.length).toBe(4);
    const ids = new Set(THINGS.map((x) => x.id));
    for (const p of picks) expect(ids.has(p.thing.id)).toBe(true);
    expect(picks.map((p) => p.thing.id)).not.toContain("f0");
    expect(picks.map((p) => p.thing.id)).not.toContain("m0");
  });
  it("projects the present state: what was just kept brings its own neighbours, by the person's own link first", () => {
    const picks = compose();
    const mirror = picks.filter((p) => p.role === "mirror").map((p) => p.thing.id);
    expect(mirror).toContain("f3"); // the person linked m0 to f3 themself
    expect(mirror.some((id) => ["m1", "m2"].includes(id))).toBe(true); // same label as the record kept this week
    expect(picks.find((p) => p.thing.id === "f3")?.from).toBe("m0");
  });
  it("keeps the unseen side to one slot, and it is a side of the person's own world", () => {
    const picks = compose();
    const unseen = picks.filter((p) => p.role === "unseen");
    expect(unseen.length).toBeLessThanOrEqual(1);
    expect(unseen[0]?.thing.kind).toBe("place"); // the thinnest side, untouched for 200 days
  });
  it("is the same all day and does not reshuffle when the person reacts to it", () => {
    const morning = compose().map((p) => p.thing.id);
    const liked: Signal[] = [{ entityId: morning[0], kind: "liked", at: new Date("2026-11-14T10:00:00Z") }, { entityId: morning[1], kind: "seen", at: new Date("2026-11-14T10:05:00Z") }];
    expect(compose(liked, new Date("2026-11-14T22:00:00Z")).map((p) => p.thing.id)).toEqual(morning);
  });
  it("never shows what the person turned away from, and rests what they looked at before today", () => {
    const first = compose().map((p) => p.thing.id);
    const said: Signal[] = [{ entityId: first[0], kind: "disliked", at: days(0.1) }, { entityId: first[1], kind: "seen", at: days(3) }];
    const next = compose(said).map((p) => p.thing.id);
    expect(next).not.toContain(first[0]);
    expect(next).not.toContain(first[1]);
    expect(next.length).toBe(4);
  });
  it("cannot be moved by attention: 500 views of one thing change nothing", () => {
    const base = compose().map((p) => p.thing.id);
    const target = THINGS.find((x) => !base.includes(x.id) && x.id !== "f0" && x.id !== "m0")!;
    const looked: Signal[] = Array.from({ length: 500 }, () => ({ entityId: target.id, kind: "seen" as const, at: new Date("2026-11-14T08:00:00Z") }));
    expect(compose(looked).map((p) => p.thing.id)).toEqual(base);
  });
  it("still fills from the person's own archive when nothing is connected, and turns with the day", () => {
    const loose = Array.from({ length: 20 }, (_, i) => t(`n${i}`, "note", [], 5 + i));
    const at = (now: Date) => composeToday({ things: loose, graph: buildGraph(loose, []), portrait: portrait(loose, []), signals: [], now, salt: "ws" }).map((p) => p.thing.id);
    const today = at(NOW);
    expect(today.length).toBe(4);
    expect(at(new Date(NOW.getTime() + 864e5))).not.toEqual(today);
  });
  it("says nothing when there is too little to reflect", () => {
    expect(compose([], NOW, THINGS.slice(0, 2))).toEqual([]);
  });
});
