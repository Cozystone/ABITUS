import { describe, it, expect } from "vitest";
import { ruleCandidates, proximityCandidates } from "./rules";

const e = (id: string, kind: string, title: string, year?: number, attributes: Record<string, unknown> = {}, tags: string[] = []) =>
  ({ id, kind, title, year: year ?? null, attributes, tags }) as never;

describe("ruleCandidates", () => {
  it("finds shared makers through world relations", () => {
    const ents = [e("a", "film", "Chungking Express", 1994), e("b", "film", "In the Mood for Love", 2000), e("m", "person", "Wong Kar-wai")];
    const rels = [
      { fromEntityId: "a", toEntityId: "m", predicate: "directed_by" },
      { fromEntityId: "b", toEntityId: "m", predicate: "directed_by" },
    ];
    const c = ruleCandidates(ents, rels);
    const sm = c.find((x) => x.predicate === "shared_maker");
    expect(sm).toBeTruthy();
    expect(sm!.evidence.via).toEqual(["m"]);
    expect(sm!.evidence.detail).toContain("Wong Kar-wai");
  });

  it("finds cross-domain shared attributes with higher confidence", () => {
    const ents = [
      e("x", "object", "Barbican Estate", 1976, { architectural_style: ["Brutalism"] }),
      e("y", "music", "Some Track", 1976, { architectural_style: ["brutalism"] }),
      e("z", "object", "Trellick Tower", 1972, { architectural_style: ["Brutalism"] }),
    ];
    const c = ruleCandidates(ents, []);
    const xy = c.find((r) => r.predicate === "shared_attribute" && [r.fromEntityId, r.toEntityId].includes("y"));
    const xz = c.find((r) => r.predicate === "shared_attribute" && r.fromEntityId === "x" && r.toEntityId === "z");
    expect(xy!.confidence).toBeGreaterThan(xz!.confidence);
    expect(c.filter((r) => r.predicate === "same_era").length).toBe(3);
  });

  it("never pairs provider fact nodes with each other on bookkeeping attributes", () => {
    const ents = [
      e("f1", "person", "Wong Kar-wai", 1958, { derivedFrom: "wikidata", isFactNode: true }),
      e("f2", "person", "Tony Leung", 1962, { derivedFrom: "wikidata", isFactNode: true }),
      e("s1", "film", "Chungking Express", 1994, { derivedFrom: "wikidata" }),
    ];
    const c = ruleCandidates(ents, []);
    expect(c).toHaveLength(0);
  });

  it("does not connect entities with nothing in common", () => {
    const c = ruleCandidates([e("p", "film", "A"), e("q", "place", "B")], []);
    expect(c).toHaveLength(0);
  });
});

describe("proximityCandidates", () => {
  it("links entities placed close together on the canvas", () => {
    const c = proximityCandidates([
      { entityId: "a", x: 0, y: 0, w: 100, h: 100 },
      { entityId: "b", x: 120, y: 10, w: 100, h: 100 },
      { entityId: "c", x: 900, y: 900, w: 100, h: 100 },
      { entityId: null, x: 130, y: 10, w: 10, h: 10 },
    ]);
    expect(c).toHaveLength(1);
    expect(c[0].layer).toBe("personal");
  });
});
