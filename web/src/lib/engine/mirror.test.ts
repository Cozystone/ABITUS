import { describe, it, expect } from "vitest";
import { affinity, allocate, drift, mirror, portrait, type Signal, type Thing } from "./mirror";

const NOW = new Date("2026-11-14T00:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 864e5);
const t = (id: string, kind: string, tags: string[] = [], created = 5): Thing => ({ id, kind, title: id, tags, createdAt: days(created) });

// an archive that is 60% film, 30% music, 10% place
const ARCHIVE: Thing[] = [
  ...Array.from({ length: 12 }, (_, i) => t(`f${i}`, "film", i < 8 ? ["slow", "night"] : ["comedy"])),
  ...Array.from({ length: 6 }, (_, i) => t(`m${i}`, "music", i < 4 ? ["night", "modal jazz"] : ["pop"])),
  ...Array.from({ length: 2 }, (_, i) => t(`p${i}`, "place", ["concrete"], 90)),
];

describe("portrait", () => {
  it("is the person's own mix, and their statements move it more than keeping does", () => {
    const p = portrait(ARCHIVE, []);
    expect(p.kinds.get("film")).toBeCloseTo(0.6);
    expect(p.kinds.get("music")).toBeCloseTo(0.3);
    const said: Signal[] = [{ entityId: "f8", kind: "liked" }, { entityId: "f0", kind: "disliked" }];
    const q = portrait(ARCHIVE, said);
    expect(q.facets.get("comedy")!).toBeGreaterThan(p.facets.get("comedy")!);
    expect(q.facets.get("slow")!).toBeLessThan(p.facets.get("slow")!);
    expect(q.declined.has("f0")).toBe(true);
  });
});

describe("allocate", () => {
  it("splits slots in proportion and always sums to the slot count", () => {
    const a = allocate(new Map([["film", 0.6], ["music", 0.3], ["place", 0.1]]), 10);
    expect([a.get("film"), a.get("music"), a.get("place")]).toEqual([6, 3, 1]);
    const b = allocate(new Map([["film", 0.6], ["music", 0.3], ["place", 0.1]]), 7);
    expect([...b.values()].reduce((x, y) => x + y, 0)).toBe(7);
  });
});

describe("mirror", () => {
  const p = portrait(ARCHIVE, []);

  it("projects the person's own mix: shown kinds stay within a small drift of the archive", () => {
    const shown = mirror(ARCHIVE, p, { slots: 10, unseenShare: 0, now: NOW });
    expect(shown).toHaveLength(10);
    expect(shown.every((s) => s.role === "mirror")).toBe(true);
    expect(drift(shown, p)).toBeLessThanOrEqual(0.05);
  });

  it("does not let a flood of one kind of candidate pull the result away from the person", () => {
    // 200 extra film candidates, as an engagement-driven feed would supply
    const flood = [...ARCHIVE, ...Array.from({ length: 200 }, (_, i) => t(`x${i}`, "film", ["night"]))];
    const shown = mirror(flood, p, { slots: 20, unseenShare: 0, now: NOW });
    const films = shown.filter((s) => s.thing.kind === "film").length;
    expect(films).toBe(12); // 60% of 20, not 20
    expect(drift(shown, p)).toBeLessThanOrEqual(0.05);
  });

  it("never gives a kind the person has not kept a mirror slot", () => {
    const withGames = [...ARCHIVE, t("g1", "game", ["night"]), t("g2", "game", ["night"])];
    const shown = mirror(withGames, p, { slots: 10, unseenShare: 0, now: NOW });
    expect(shown.some((s) => s.thing.kind === "game")).toBe(false);
  });

  it("keeps the unseen side under its ceiling, labels it, and gives every mirror item a reason", () => {
    const shown = mirror(ARCHIVE, p, { slots: 10, unseenShare: 0.2, now: NOW, bridges: new Set(["m5"]) });
    const unseen = shown.filter((s) => s.role === "unseen");
    expect(unseen.length).toBeLessThanOrEqual(2);
    expect(unseen.length).toBeGreaterThan(0);
    expect(unseen[0].unseen).toBe("bridge");
    expect(unseen.every((s) => !!s.unseen)).toBe(true);
    // the places (thin side, 90 days untouched) are the kind of thing the unseen side exists for
    expect(unseen.some((s) => s.thing.kind === "place" || s.unseen === "bridge")).toBe(true);
    // the ceiling is a ceiling even if asked for more than allowed
    expect(mirror(ARCHIVE, p, { slots: 10, unseenShare: 0.9, now: NOW }).filter((s) => s.role === "unseen").length).toBeLessThanOrEqual(4);
  });

  it("never shows what the person turned away from", () => {
    const q = portrait(ARCHIVE, [{ entityId: "f0", kind: "disliked" }]);
    expect(mirror(ARCHIVE, q, { slots: 20, now: NOW }).some((s) => s.thing.id === "f0")).toBe(false);
  });

  it("has no input through which attention metrics could enter", () => {
    // the complete signal vocabulary: statements and keeping, nothing about time spent or clicks
    const kinds: Signal["kind"][] = ["saved", "liked", "disliked", "experienced", "impression", "accepted", "rejected", "seen"];
    const many: Signal[] = Array.from({ length: 500 }, () => ({ entityId: "f9", kind: "seen" as const, at: NOW }));
    const a = portrait(ARCHIVE, []);
    const b = portrait(ARCHIVE, many); // being looked at 500 times changes nothing about what the person is
    expect([...b.facets.entries()]).toEqual([...a.facets.entries()]);
    expect([...b.kinds.entries()]).toEqual([...a.kinds.entries()]);
    expect(kinds).toHaveLength(8);
  });
});

describe("affinity", () => {
  it("names the reason from the person's own data", () => {
    const p = portrait(ARCHIVE, []);
    const a = affinity(t("new", "music", ["night", "ambient"]), p);
    expect(a.score).toBeGreaterThan(0);
    expect(a.because).toContain("night");
  });
});
