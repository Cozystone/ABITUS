import { describe, it, expect } from "vitest";
import { acceptExtracted, planMessage } from "./plan";
import { grounded } from "./ground";

describe("planMessage", () => {
  it("files links, each as its own item, and keeps the words around them", () => {
    const p = planMessage("https://example.com/a and https://example.com/b.\n좋았던 것들");
    expect(p.intent).toBe("save");
    expect(p.items.filter((i) => i.type === "url").map((i) => (i as { url: string }).url)).toEqual(["https://example.com/a", "https://example.com/b"]);
    expect(p.items.some((i) => i.type !== "url")).toBe(true);
  });
  it("reads short lines as a list of things", () => {
    const p = planMessage("화양연화\nKind of Blue\n- Barbican Estate");
    expect(p.items).toHaveLength(3);
    expect(p.items.every((i) => i.type === "lookup")).toBe(true);
  });
  it("keeps a piece of writing as one note", () => {
    const p = planMessage("Capture gate abc\nA second line makes this a note.");
    expect(p.items).toHaveLength(1);
    expect(p.items[0].type).toBe("note");
    expect((p.items[0] as { text: string }).text).toContain("Capture gate abc");
  });
  it("recognises a quote with its author", () => {
    const p = planMessage('"Less, but better." — Dieter Rams');
    expect(p.items[0]).toMatchObject({ type: "quote", author: "Dieter Rams" });
  });
  it("treats a question as a question about the archive, in Korean and English", () => {
    expect(planMessage("내가 담은 재즈 뭐 있어?").intent).toBe("ask");
    expect(planMessage("what did I keep about concrete?").intent).toBe("ask");
    expect(planMessage("Kind of Blue").intent).toBe("save");
  });
  it("routes a question by what it is about, without a model", () => {
    expect(planMessage("요즘 내가 끌리는 건?")).toMatchObject({ intent: "ask", topic: "lately" });
    expect(planMessage("What am I drawn to lately?")).toMatchObject({ intent: "ask", topic: "lately" });
    expect(planMessage("한동안 안 본 것 보여줘")).toMatchObject({ intent: "ask", topic: "quiet" });
    expect(planMessage("한동안 안 본 것")).toMatchObject({ intent: "ask", topic: "quiet" });
    expect(planMessage("Paris, Texas와 닿는 것")).toMatchObject({ intent: "ask", topic: "near", subject: "Paris, Texas" });
    expect(planMessage("What goes with Kind of Blue?")).toMatchObject({ intent: "ask", topic: "near", subject: "Kind of Blue" });
    expect(planMessage("내가 담은 재즈 뭐 있어?")).toMatchObject({ intent: "ask", topic: "find" });
  });
  it("respects a kind prefix", () => {
    const p = planMessage("film: Stalker");
    expect(p.items[0]).toMatchObject({ type: "lookup", hint: "film", query: "Stalker" });
  });
});

describe("acceptExtracted", () => {
  it("only accepts titles the person actually wrote", () => {
    const msg = "어제 화양연화 보고 Ryuichi Sakamoto async 들었는데 좋았어";
    const out = acceptExtracted(msg, [{ kind: "film", title: "화양연화" }, { kind: "album", title: "async" }, { kind: "film", title: "Chungking Express" }, { kind: "weird", title: "Ryuichi Sakamoto" }], ["film", "album", "artist", "object"]);
    expect(out.map((o) => o.title)).toEqual(["화양연화", "async", "Ryuichi Sakamoto"]);
    expect(out[2].kind).toBe("object");
  });
});

describe("grounded", () => {
  const found = [{ title: "Paris, Texas" }, { title: "Less, but better." }, { title: "Blue in Green" }];
  it("keeps sentences that name the person's own things and drops the rest", () => {
    expect(grounded("오랜만에 Paris, Texas와 Blue in Green을 떠올려 보세요. 아카이브에서 고이 간직해 온 작품들입니다.", found)).toBe("오랜만에 Paris, Texas와 Blue in Green을 떠올려 보세요.");
  });
  it("does not split inside a title that ends with a full stop", () => {
    expect(grounded("최근에는 Less, but better. 그리고 Blue in Green에 끌리셨어요. 멋진 취향이네요!", found)).toBe("최근에는 Less, but better. 그리고 Blue in Green에 끌리셨어요.");
  });
  it("says nothing when the model named none of the listed things (a translated title does not count)", () => {
    expect(grounded("파리, 텍사스를 다시 보세요.", found)).toBe("");
  });
});
