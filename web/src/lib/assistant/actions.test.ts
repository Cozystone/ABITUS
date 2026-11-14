import { describe, it, expect } from "vitest";
import { parseDecision, validate } from "./actions";

describe("validate", () => {
  it("keeps only names the person wrote themself", () => {
    const msg = "어제 화양연화 보고 Kind of Blue 들었어, 담아둬";
    expect(validate([{ do: "keep", items: ["화양연화", "Kind of Blue", "Chungking Express"] }], msg)).toEqual([{ do: "keep", items: ["화양연화", "Kind of Blue"] }]);
    expect(validate([{ do: "keep", items: ["Something else"] }], msg)).toEqual([]);
    expect(validate([{ do: "note", text: "a line the model made up" }], msg)).toEqual([]);
  });
  it("accepts the assistant's own actions and drops anything else", () => {
    const out = validate(
      [
        { do: "open", view: "board" },
        { do: "open", view: "admin" },
        { do: "delete", item: "everything" },
        { do: "board", item: "Paris, Texas" },
      ],
      "보드 열고 Paris, Texas 올려줘",
    );
    expect(out).toEqual([{ do: "open", view: "board" }, { do: "board", item: "Paris, Texas" }]);
    // an out-of-range ceiling is not passed on; an account the app cannot sync is not synced
    expect(validate([{ do: "discover", unseen: 0.9 }, { do: "sync", provider: "instagram" }], "새로운 거 찾아줘")).toEqual([{ do: "discover", unseen: undefined }]);
  });
  it("runs at most four actions and nothing that is not an object", () => {
    expect(validate([{ do: "lately" }, { do: "quiet" }, { do: "trends" }, { do: "lately" }, { do: "quiet" }], "x")).toHaveLength(4);
    expect(validate(["open the board", null, 3], "x")).toEqual([]);
    expect(validate("open", "x")).toEqual([]);
  });
  it("sets an ID or a line only to words the person wrote", () => {
    expect(validate([{ do: "profile", handle: "anseok", public: true }], "내 아이디 anseok으로 하고 공개해줘")).toEqual([{ do: "profile", handle: "anseok", bio: undefined, public: true }]);
    expect(validate([{ do: "profile", handle: "cool.person" }], "아이디 하나 만들어줘")).toEqual([]);
  });
});

describe("parseDecision", () => {
  it("reads the reply with or without a code fence", () => {
    expect(parseDecision('```json\n{"say":"","actions":[{"do":"open","view":"discover"}]}\n```', "발견하기 열어줘")).toEqual({ say: "", actions: [{ do: "open", view: "discover" }] });
    expect(parseDecision('{"say":"안녕하세요.","actions":[]}', "안녕")).toEqual({ say: "안녕하세요.", actions: [] });
  });
  it("gives nothing when the reply is not the agreed shape", () => {
    expect(parseDecision("I opened the board for you.", "보드 열어줘")).toBeNull();
    expect(parseDecision("{not json}", "x")).toBeNull();
  });
});
