/**
 * Gate 4 (LLM path) and image upload. The LLM cases run only when /api/status reports a text provider other than
 * "none" (e.g. local Ollama with llama3.1); otherwise they are skipped, never faked.
 */
import { test, expect } from "@playwright/test";
import { login, saveManual } from "./helpers";

test.describe.configure({ mode: "serial" });
test.setTimeout(300_000); // local 8B models: generation + retry + grounding can take a few minutes

test("image upload: variants, sha256, dominant colour, authenticated serving, canvas placement", async ({ page }) => {
  await login(page);
  // 64x64 solid red PNG generated in the browser so the test needs no fixture file
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = "#b5452b";
    g.fillRect(0, 0, 64, 64);
    return c.toDataURL("image/png");
  });
  const buffer = Buffer.from(dataUrl.split(",")[1], "base64");
  const res = await page.request.post("/api/capture/upload", {
    multipart: { file: { name: "oxide.png", mimeType: "image/png", buffer }, title: "Oxide red swatch", placeOnCanvas: "true" },
  });
  expect(res.ok()).toBeTruthy();
  const j = await res.json();
  expect(j.entity.kind).toBe("image");
  expect(j.entity.attributes.width).toBe(64);
  expect(j.source.sha256).toHaveLength(64);
  expect(j.entity.attributes.dominantColor).toMatch(/^#[0-9a-f]{6}$/);
  expect(j.placed?.objectId).toBeTruthy();
  const img = await page.request.get(j.entity.coverUrl);
  expect(img.ok()).toBeTruthy();
  expect(img.headers()["content-type"]).toBe("image/webp");
  // another session must not be able to read it: unauthenticated request is rejected
  const anon = await page.context().browser()!.newContext();
  const denied = await anon.request.get(`${process.env.MOTIVE_BASE_URL ?? "http://localhost:3131"}${j.entity.coverUrl}`);
  expect(denied.status()).toBe(401);
  await anon.close();
});

test("GATE 4 (LLM): hypotheses are labelled with provider/model, cite only real items, and uncited claims are dropped", async ({ page }) => {
  await login(page);
  const status = await page.request.get("/api/status").then((r) => r.json());
  test.skip(status.ai.text.provider === "none", "no LLM provider configured — LLM path not exercised");
  const a = await saveManual(page, { kind: "film", title: "Stalker", year: 1979, attributes: { directed_by: ["Andrei Tarkovsky"], has_genre: ["science fiction film"] }, tags: ["long takes", "ruins"] });
  const b = await saveManual(page, { kind: "place", title: "Barbican Estate", year: 1982, attributes: { architectural_style: ["Brutalism"], made_of: ["concrete"] }, tags: ["brutalism"] });
  const c = await saveManual(page, { kind: "music", title: "Music for Airports", year: 1978, attributes: { performed_by: ["Brian Eno"], has_genre: ["ambient"] }, tags: ["ambient", "loops"] });
  const r = await page.request.post("/api/insights").then((res) => res.json());
  expect(r.provider).toBe(status.ai.text.provider);
  const llm = (r.created as { provider: string; model: string | null; evidence: { entityIds: string[] }[]; statement: string; confidence: number }[]).filter((h) => h.provider !== "rules");
  expect(llm.length, `no LLM hypotheses created; server note: ${r.note ?? "none"}`).toBeGreaterThan(0);
  const known = new Set((await page.request.get("/api/entities?facts=1").then((res) => res.json())).entities.map((e: { id: string }) => e.id));
  for (const h of llm) {
    expect(h.model).toBeTruthy();
    expect(h.evidence.length).toBeGreaterThan(0);
    for (const ev of h.evidence) {
      expect(ev.entityIds.length).toBeGreaterThan(0);
      for (const id of ev.entityIds) expect(known.has(id)).toBeTruthy();
    }
    expect(h.confidence).toBeGreaterThanOrEqual(0);
    expect(h.confidence).toBeLessThanOrEqual(1);
    expect(h.statement).not.toMatch(/personality|introvert|extrovert|diagnos/i);
  }
  expect([a, b, c].every((s) => s.entity.id)).toBeTruthy();
});

test("embeddings: backfill stores vectors and similarity candidates carry model evidence (skipped without provider)", async ({ page }) => {
  await login(page);
  const status = await page.request.get("/api/status").then((r) => r.json());
  test.skip(status.ai.embeddings.provider === "none", "no embedding provider configured");
  const bf = await page.request.post("/api/embeddings").then((r) => r.json());
  expect(bf.provider).toBe(status.ai.embeddings.provider);
  const sim = await page.request.get("/api/embeddings").then((r) => r.json());
  for (const c of sim.candidates) {
    expect(c.predicate).toBe("semantically_similar");
    expect(c.evidence.detail).toContain("cosine similarity");
    expect(c.evidence.detail).toContain(status.ai.embeddings.model);
    expect(c.fromEntityId).not.toBe(c.toEntityId);
  }
});
