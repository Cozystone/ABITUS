import { describe, expect, it } from "vitest";
import { mediumAffinity } from "./medium-affinity";

describe("recommendation evidence by medium", () => {
  const photo = { kind: "image", tags: ["monochrome"], weight: 1 };
  const track = { kind: "music", tags: ["jazz"], weight: 1 };
  it("uses visual evidence across photography and art, without reading album metadata as visual taste", () => {
    expect(mediumAffinity("artwork", ["monochrome"], [photo, track])).toBeGreaterThan(0);
    expect(mediumAffinity("image", ["jazz"], [track])).toBe(0);
  });
  it("requires a matching fact and leaves unrelated candidates tied", () => {
    expect(mediumAffinity("album", ["jazz"], [track])).toBeGreaterThan(0);
    expect(mediumAffinity("text", ["jazz"], [track])).toBe(0);
    expect(mediumAffinity("image", ["architecture"], [photo])).toBe(0);
  });
});
