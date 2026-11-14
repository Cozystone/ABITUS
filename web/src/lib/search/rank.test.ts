import { describe, it, expect } from "vitest";
import { diversify, fuse, lexicalScore } from "./rank";

describe("lexicalScore", () => {
  it("ranks exact title above partial title above other fields, and needs every token", () => {
    expect(lexicalScore("kind of blue", { title: "Kind of Blue" })).toBe(1);
    expect(lexicalScore("blue", { title: "Kind of Blue" })).toBe(0.85);
    expect(lexicalScore("blue kind", { title: "Kind of Blue" })).toBe(0.75);
    expect(lexicalScore("modal jazz", { title: "Kind of Blue", tags: ["modal jazz"] })).toBe(0.7);
    expect(lexicalScore("stairwell", { title: "Note", text: "light in the stairwell" })).toBe(0.5);
    expect(lexicalScore("blue train", { title: "Kind of Blue" })).toBe(0);
    expect(lexicalScore("화양", { title: "화양연화" })).toBe(0.85);
  });
});

describe("fuse", () => {
  it("rewards ids that appear in several lists", () => {
    const f = fuse([
      { ids: ["a", "b"], weight: 1 },
      { ids: ["b", "c"], weight: 0.8 },
    ]);
    expect(f.get("b")!).toBeGreaterThan(f.get("a")!);
    expect(f.get("a")!).toBeGreaterThan(f.get("c")!);
  });
});

describe("diversify", () => {
  it("never lets one kind run more than twice while others wait, keeping order inside a kind", () => {
    const items = ["i1", "i2", "i3", "i4", "t1", "p1", "i5"].map((id) => ({ id, kind: id[0] }));
    const out = diversify(items, (x) => x.kind).map((x) => x.id);
    expect(out).toEqual(["i1", "i2", "t1", "i3", "i4", "p1", "i5"]);
  });
  it("returns everything when only one kind exists", () => {
    const items = ["a", "b", "c"].map((id) => ({ id, kind: "x" }));
    expect(diversify(items, (x) => x.kind)).toHaveLength(3);
  });
});
