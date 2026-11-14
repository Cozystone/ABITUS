import { describe, it, expect } from "vitest";
import type { Thing } from "./mirror";
import { trends } from "./trends";

const NOW = new Date("2026-11-14T09:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 864e5);
let seq = 0;
const kept = (ago: number, kind: string, tags: string[], weight = 0.7): Thing => ({ id: `t${seq++}`, kind, title: tags.join(" "), tags, weight, bulk: true, createdAt: days(ago) });

describe("trends", () => {
  it("sees what rose and what faded between the stretch before and the recent one", () => {
    const things: Thing[] = [
      // the earlier stretch: mostly AI talks, some jazz
      ...Array.from({ length: 10 }, (_, i) => kept(60 + i * 5, "video", ["AI 관련"])),
      ...Array.from({ length: 4 }, (_, i) => kept(70 + i * 9, "music", ["jazz"])),
      // lately: jazz hip hop took over, AI almost gone
      ...Array.from({ length: 8 }, (_, i) => kept(2 + i * 3, "music", ["jazz hip hop"])),
      ...Array.from({ length: 3 }, (_, i) => kept(4 + i * 7, "music", ["jazz"])),
      kept(20, "video", ["AI 관련"]),
    ];
    const t = trends(things, NOW);
    expect(t.rising.map((x) => x.key)).toContain("word:jazz hip hop");
    expect(t.rising.find((x) => x.key === "word:jazz hip hop")).toMatchObject({ fresh: true, label: "jazz hip hop" });
    expect(t.rising.map((x) => x.key)).toContain("kind:music");
    expect(t.fading.map((x) => x.key)).toContain("word:ai 관련");
    expect(t.fading.map((x) => x.key)).not.toContain("word:jazz");
    // the things behind a rising thread are the recent ones, newest first
    const ids = t.rising.find((x) => x.key === "word:jazz hip hop")!.ids;
    expect(ids).toHaveLength(8);
    const at = (id: string) => things.find((x) => x.id === id)!.createdAt!.getTime();
    expect(at(ids[0])).toBeGreaterThan(at(ids[7]));
  });
  it("is not fooled by a pile saved for later", () => {
    const things: Thing[] = [
      ...Array.from({ length: 8 }, (_, i) => kept(60 + i * 5, "music", ["jazz"])),
      ...Array.from({ length: 6 }, (_, i) => kept(3 + i * 4, "music", ["jazz"])),
      // thirty videos dumped on a watch-later pile this month: they say almost nothing
      ...Array.from({ length: 30 }, (_, i) => kept(1 + (i % 20), "video", ["Watch later"], 0.1)),
    ];
    const t = trends(things, NOW);
    expect(t.fading.map((x) => x.key)).not.toContain("word:jazz");
    expect(t.fading.map((x) => x.key)).not.toContain("kind:music");
  });
  it("claims nothing when there is too little to compare", () => {
    const t = trends([kept(2, "music", ["a"]), kept(3, "music", ["a"]), kept(90, "video", ["b"])], NOW);
    expect(t.rising).toEqual([]);
    expect(t.fading).toEqual([]);
  });
  it("counts by the day a thing was kept, so an import made today moves nothing", () => {
    // everything was imported today, but kept evenly over the last half year
    const things = Array.from({ length: 40 }, (_, i) => kept(i * 5, i % 2 ? "music" : "video", [i % 2 ? "jazz" : "talks"]));
    const t = trends(things, NOW);
    expect(t.rising).toEqual([]);
    expect(t.fading).toEqual([]);
  });
});
