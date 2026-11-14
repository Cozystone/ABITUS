/**
 * ABITUS feasibility gates (PART 9). Each test is the reproducible pass criterion for one gate.
 * Run: pnpm dev --port 3131 (in another shell) then pnpm test:e2e
 */
import { test, expect } from "@playwright/test";
import { login, saveManual } from "./helpers";

const ONLINE = process.env.MOTIVE_OFFLINE !== "1";

test.describe.configure({ mode: "serial" });

test("GATE 0 — environment: status endpoint reports db, providers and AI mode honestly", async ({ request }) => {
  const res = await request.get("/api/status");
  expect(res.ok()).toBeTruthy();
  const s = await res.json();
  expect(s.ok).toBe(true);
  expect(["pglite", "postgres"]).toContain(s.db.driver);
  expect(s.providers.musicbrainz).toBe(true);
  expect(typeof s.ai.text.provider).toBe("string");
});

test("GATE 1 — canvas: 100 mixed objects are placed, persisted and restored with exact positions", async ({ page }) => {
  await login(page);
  const kinds = ["image", "text", "film", "music", "place", "object", "note", "url"];
  const ids: string[] = [];
  for (let i = 0; i < 12; i++) {
    const r = await saveManual(page, { kind: kinds[i % kinds.length], title: `G1 item ${i}`, year: 1950 + i, attributes: { text: `text ${i}` } });
    ids.push(r.entity.id);
  }
  const canvasId = (await page.request.get("/api/canvas").then((r) => r.json())).defaultId as string;
  const creates = Array.from({ length: 100 }, (_, i) => ({
    id: `obj_g1_${i}_${Date.now()}`,
    entityId: i % 5 === 0 ? null : ids[i % ids.length],
    kind: i % 5 === 0 ? "note" : "entity",
    x: (i % 10) * 300,
    y: Math.floor(i / 10) * 320,
    w: 240,
    h: 260,
    rotation: 0,
    zIndex: 0,
    parentId: null,
    props: i % 5 === 0 ? { text: `note ${i}` } : {},
  }));
  const batch = await page.request.post(`/api/canvas/${canvasId}`, { data: { creates, camera: { x: 50, y: 60, z: 0.5 } } });
  expect(batch.ok()).toBeTruthy();

  await page.goto(`/w/world?view=board&canvas=${canvasId}`);
  await expect(page.getByTestId("canvas-editor")).toBeVisible();
  await expect(page.getByTestId("canvas-zoom")).toHaveText("50%");
  // move one object by dragging and verify persistence after reload
  await page.getByTestId("canvas-surface").waitFor();
  const first = page.locator(`[data-object-id="${creates[1].id}"]`);
  await expect(first).toBeVisible();
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 120, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId("canvas-save-state")).toHaveText("Saved", { timeout: 5000 });
  const movedLeft = await first.evaluate((el) => (el as HTMLElement).style.left);
  expect(movedLeft).not.toBe(`${creates[1].x}px`);

  await page.reload();
  const data = await page.request.get(`/api/canvas/${canvasId}`).then((r) => r.json());
  const stored = new Map<string, { x: number; y: number }>(data.objects.map((o: { id: string; x: number; y: number }) => [o.id, { x: o.x, y: o.y }]));
  const g1 = creates.filter((c) => stored.has(c.id));
  expect(g1.length).toBe(100);
  for (const c of creates) if (c.id !== creates[1].id) expect(stored.get(c.id)).toEqual({ x: c.x, y: c.y });
  expect(`${stored.get(creates[1].id)!.x}px`).toBe(movedLeft);
  expect(data.doc.camera.z).toBeCloseTo(0.5, 5);
});

test("GATE 2 — universal capture: heterogeneous inputs land in one model with kind-specific shape", async ({ page }) => {
  test.skip(!ONLINE, "needs network for providers");
  await login(page);
  const resolve = async (input: string, kind?: string) => page.request.post("/api/capture/resolve", { data: { input, kind } }).then((r) => r.json());
  const quote = await resolve('"Form follows function" — Louis Sullivan');
  expect(quote.candidates[0].kind).toBe("text");
  expect(quote.candidates[0].attributes.author).toBe("Louis Sullivan");
  const music = await resolve("music: So What Miles Davis");
  expect(music.providersTried).toContain("musicbrainz");
  expect(music.candidates.some((c: { kind: string; provider: string }) => c.kind === "music" && c.provider === "musicbrainz")).toBeTruthy();
  const film = await resolve("film: Tokyo Story");
  expect(film.candidates.some((c: { kind: string; provider: string }) => c.kind === "film" && c.provider === "wikidata")).toBeTruthy();
  const url = await resolve("https://www.are.na/explore");
  expect(url.candidates[0].kind).toBe("url");
  expect(url.candidates[0].attributes.url).toContain("are.na");
  // save the film and verify world facts were materialised with provenance
  const filmCand = film.candidates.find((c: { kind: string; provider: string }) => c.kind === "film" && c.provider === "wikidata");
  const saved = await page.request.post("/api/capture/save", { data: { candidate: filmCand } }).then((r) => r.json());
  expect(saved.worldRelations).toBeGreaterThan(0);
  const detail = await page.request.get(`/api/entities/${saved.entity.id}`).then((r) => r.json());
  expect(detail.source.provider).toBe("wikidata");
  expect(detail.relations.every((r: { layer: string; provider: string }) => r.layer === "world" && r.provider === "wikidata")).toBeTruthy();
});

test("GATE 3 — ontology: five entity kinds with sourced relations are stored and traversable", async ({ page }) => {
  await login(page);
  const film = await saveManual(page, { kind: "film", title: "G3 Film", year: 1994, worldFacts: [{ predicate: "directed_by", objectTitle: "G3 Director", objectKind: "person" }, { predicate: "has_genre", objectTitle: "G3 Genre", objectKind: "object" }] });
  const music = await saveManual(page, { kind: "music", title: "G3 Track", year: 1995, worldFacts: [{ predicate: "has_genre", objectTitle: "G3 Genre", objectKind: "object" }] });
  const place = await saveManual(page, { kind: "place", title: "G3 Place", attributes: { architectural_style: ["Brutalism"] } });
  const object = await saveManual(page, { kind: "object", title: "G3 Chair", attributes: { architectural_style: ["brutalism"] } });
  const person = await saveManual(page, { kind: "person", title: "G3 Director" });
  const rel = await page.request.post("/api/relations", { data: { fromEntityId: place.entity.id, toEntityId: object.entity.id, predicate: "related_to", note: "seen together" } }).then((r) => r.json());
  expect(rel.relation.sourceKind).toBe("user");
  await page.request.post("/api/relations?action=propose");
  const graph = await page.request.get(`/api/graph?entityId=${film.entity.id}&depth=2`).then((r) => r.json());
  const kinds = new Set(graph.nodes.map((n: { kind: string }) => n.kind));
  expect(kinds.size).toBeGreaterThanOrEqual(3);
  const labels = graph.nodes.map((n: { label: string }) => n.label);
  expect(labels).toContain("G3 Genre");
  expect(labels).toContain("G3 Track"); // reached through the shared genre (2 hops)
  expect(graph.edges.every((e: { evidence: unknown; sourceKind: string }) => e.evidence && e.sourceKind)).toBeTruthy();
  const all = await page.request.get("/api/relations").then((r) => r.json());
  const placeObj = all.relations.find((r: { fromEntityId: string; toEntityId: string; predicate: string }) => r.predicate === "shared_attribute" && [r.fromEntityId, r.toEntityId].includes(place.entity.id) && [r.fromEntityId, r.toEntityId].includes(object.entity.id));
  expect(placeObj).toBeTruthy();
  expect(placeObj.evidence.detail).toContain("brutalism");
  expect(person.entity.id).toBeTruthy();
  expect(music.entity.id).toBeTruthy();
});

test("GATE 4 — discovery/insights: connections across domains carry evidence, never bare prose", async ({ page }) => {
  await login(page);
  const ins = await page.request.post("/api/insights").then((r) => r.json());
  expect(["rules", "anthropic", "ollama"]).toContain(ins.provider);
  const list = await page.request.get("/api/insights").then((r) => r.json());
  expect(list.hypotheses.length).toBeGreaterThan(0);
  for (const h of list.hypotheses) {
    expect(h.evidence.length).toBeGreaterThan(0);
    expect(h.evidence.every((e: { entityIds: string[] }) => e.entityIds.length > 0)).toBeTruthy();
    expect(h.provider).toBeTruthy();
  }
  const fb = await page.request.patch(`/api/insights/${list.hypotheses[0].id}`, { data: { status: "partially_agreed", userNote: "close, but it is about texture" } }).then((r) => r.json());
  expect(fb.hypothesis.status).toBe("partially_agreed");
  if (ONLINE) {
    const d = await page.request.post("/api/discover", { data: { mode: "cross_domain", seed: 7 } }).then((r) => r.json());
    for (const it of d.items) {
      expect(it.reason.length).toBeGreaterThan(10);
      expect(it.provider).not.toBe("manual");
      expect(it.evidence.detail).toBeTruthy();
    }
  }
});

test("GATE 5 — end to end: save, arrange, explore relations, discover, respond, revisit", async ({ page }) => {
  test.setTimeout(300_000);
  await login(page);
  // 1. save (v2: global capture modal; a quote is saved without a confirmation step)
  await page.goto("/w/home");
  await page.getByTestId("capture-open").click();
  await page.getByTestId("capture-input").fill('"Less, but better." — Dieter Rams');
  await page.getByTestId("capture-submit").click();
  await expect(page.getByTestId("capture-message")).toContainText(/Saved|Already here/, { timeout: 20_000 });
  await page.keyboard.press("Escape");
  // 2. arrange on canvas
  await page.goto("/w/world?view=board");
  await expect(page.getByTestId("canvas-editor")).toBeVisible();
  await page.getByTestId("canvas-add-from-archive").click();
  await page.getByTestId("canvas-picker-item").first().click();
  await expect(page.getByTestId("canvas-save-state")).toHaveText("Saved", { timeout: 5000 });
  // 3. relations
  await page.goto("/w/graph");
  await expect(page.getByTestId("graph-counts")).toBeVisible();
  await page.getByTestId("graph-propose").click();
  await expect(page.locator('[role="status"]')).toContainText(/candidate/, { timeout: 30_000 });
  // 4. discover
  await page.goto("/w/discover");
  await expect(page.getByTestId("discover-panel")).toBeVisible();
  // 5. feedback on AI interpretation
  await page.goto("/w/dashboard");
  await page.getByTestId("insights-generate").click();
  await expect(page.getByTestId("insights-note")).toBeVisible({ timeout: 180_000 }); // a local LLM may take a few minutes
  const first = page.getByTestId("hypothesis").first();
  await expect(first).toBeVisible();
  await first.getByTestId("feedback-agree").click();
  await expect(first).toHaveAttribute("data-status", "agreed");
  // 6. revisit (v2: /w/archive redirects to the gallery; a card opens the detail panel)
  await page.goto("/w/archive");
  await expect(page).toHaveURL(/view=gallery/);
  const count = await page.getByTestId("gallery-count").textContent();
  expect(parseInt(count!, 10)).toBeGreaterThan(0);
  await page.locator("[data-testid=media-card] button").first().click();
  await expect(page.getByTestId("detail-title")).toBeVisible();
});
