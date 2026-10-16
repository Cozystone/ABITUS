import { describe, it, expect } from "vitest";
import { classifyInput } from "./classify";

describe("classifyInput", () => {
  it("detects URLs", () => {
    expect(classifyInput("https://www.are.na/explore")).toEqual({ type: "url", url: "https://www.are.na/explore" });
  });
  it("detects kind prefixes in English and Korean", () => {
    expect(classifyInput("film: In the Mood for Love")).toEqual({ type: "lookup", query: "In the Mood for Love", hint: "film" });
    expect(classifyInput("음악: Blue in Green")).toEqual({ type: "lookup", query: "Blue in Green", hint: "music" });
  });
  it("detects quotes with attribution", () => {
    expect(classifyInput('"Taste is how you choose to live" — MOTIVE')).toEqual({ type: "quote", text: "Taste is how you choose to live", author: "MOTIVE" });
  });
  it("treats long or multi-line input as text", () => {
    expect(classifyInput("line one\nline two").type).toBe("text");
  });
  it("defaults short input to an open lookup", () => {
    expect(classifyInput("Barbican Estate")).toEqual({ type: "lookup", query: "Barbican Estate", hint: "any" });
  });
  it("honours explicit kinds", () => {
    expect(classifyInput("Eames", "object")).toEqual({ type: "lookup", query: "Eames", hint: "object" });
  });
});
