import { describe, it, expect } from "vitest";
import { buildGraph, recall, resonate, type RRelation, type RThing } from "./resonance";

const fact = (from: string, to: string): RRelation => ({ from, to, layer: "world", status: "accepted" });

// two films by one director, a record kept next to one of them, an unrelated chair, and a word shared by everything
const THINGS: RThing[] = [
  { id: "chungking", tags: ["film", "night"] },
  { id: "mood", tags: ["film", "night", "rain"] },
  { id: "wkw", isFact: true },
  { id: "blue", tags: ["film", "modal jazz"] },
  { id: "chair", tags: ["film", "plywood"] },
  { id: "garden", tags: ["rain"] },
  { id: "lamp", tags: [] },
];
const RELS: RRelation[] = [
  fact("chungking", "wkw"),
  fact("mood", "wkw"),
  { from: "mood", to: "blue", layer: "personal", status: "accepted" },
  { from: "chair", to: "lamp", layer: "interpretation", status: "proposed" },
];

describe("resonance", () => {
  const g = buildGraph(THINGS, RELS);

  it("travels through a shared maker and through the person's own link", () => {
    const r = recall(g, new Map([["chungking", 1]]));
    const ids = r.map((x) => x.id);
    expect(ids[0]).toBe("mood"); // same director and a shared rarer word
    expect(ids).toContain("blue"); // reached through the person's own link from "mood"
    expect(ids.indexOf("blue")).toBeLessThan(ids.indexOf("chair") === -1 ? 99 : ids.indexOf("chair"));
    expect(ids).not.toContain("wkw"); // facts carry activation but are not results
    expect(ids).not.toContain("chungking"); // seeds are not results
  });

  it("does not let a word everything shares connect everything", () => {
    // "film" is on four of seven things: it should pass far less than "rain", which is on two
    const r = new Map(recall(g, new Map([["garden", 1]])).map((x) => [x.id, x.score]));
    expect(r.get("mood")!).toBeGreaterThan((r.get("chair") ?? 0) * 3);
  });

  it("gives an unreviewed guess much less weight than a statement by the person", () => {
    // one thing with two ways out: a link the person made and a guess nobody reviewed
    const g2 = buildGraph([{ id: "x" }, { id: "own" }, { id: "guess" }], [
      { from: "x", to: "own", layer: "personal", status: "accepted" },
      { from: "x", to: "guess", layer: "interpretation", status: "proposed" },
    ]);
    const r = new Map(recall(g2, new Map([["x", 1]])).map((v) => [v.id, v.score]));
    expect(r.get("own")!).toBeGreaterThan(r.get("guess")! * 4);
    // and a guess that is the only way out still passes only a little
    const g3 = buildGraph([{ id: "x" }, { id: "guess" }], [{ from: "x", to: "guess", layer: "interpretation", status: "proposed" }]);
    expect(recall(g3, new Map([["x", 1]]))[0].score).toBeLessThan(0.25);
  });

  it("conserves activation and is deterministic", () => {
    const s = resonate(g, new Map([["mood", 1]]));
    const total = [...s.values()].reduce((a, v) => a + v, 0);
    expect(total).toBeCloseTo(1, 6);
    expect([...resonate(g, new Map([["mood", 1]])).entries()]).toEqual([...s.entries()]);
  });

  it("stays inside the person's graph: an unknown seed recalls nothing", () => {
    expect(recall(g, new Map([["nowhere", 1]]))).toEqual([]);
  });

  it("a lower restart reaches further", () => {
    const near = new Map(recall(g, new Map([["chungking", 1]]), 40, { restart: 0.6 }).map((x) => [x.id, x.score]));
    const far = new Map(recall(g, new Map([["chungking", 1]]), 40, { restart: 0.15 }).map((x) => [x.id, x.score]));
    expect(far.get("blue")!).toBeGreaterThan(near.get("blue")!);
  });
});
