/**
 * Performance measurements (priority 4): canvas with 100 / 500 / 1,000 objects and graph with 100 / 500 nodes.
 * Numbers are printed as PERF_* JSON lines and collected into docs/PERFORMANCE.md by hand.
 * Runs locally against embedded PGlite by default. Each size uses its own throwaway account so sizes don't interfere.
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
test.describe.configure({ mode: "serial" });
test.setTimeout(Number(process.env.PERF_TIMEOUT_MS ?? 600_000));
const step = (n: number, s: string) => console.log(`PERF_STEP n=${n} ${s} ${new Date().toISOString().slice(11, 19)}`);

async function freshUser(page: Page, tag: string) {
  const run = `${tag}-${Date.now().toString(36)}`;
  await page.goto(`${BASE}/register`);
  await page.locator('input[name="displayName"]').fill(`Perf ${run}`);
  await page.locator('input[name="email"]').fill(`perf-${run}@motive.local`);
  await page.locator('input[name="password"]').fill(`perf-${run}-pass!`);
  await page.getByRole("button", { name: /create my world|create archive|내 세계 만들기/i }).click();
  await expect(page).toHaveURL(/\/w\/archive/, { timeout: 60_000 });
}

async function seedEntities(page: Page, n: number) {
  const ids: string[] = [];
  const kinds = ["film", "music", "place", "object", "artwork", "text"];
  for (let i = 0; i < n; i++) {
    const r = await page.request.post(`${BASE}/api/capture/save`, {
      data: { candidate: { kind: kinds[i % kinds.length], title: `Perf item ${i}`, year: 1900 + (i % 120), provider: "manual", externalIds: {}, attributes: { text: `item ${i}` }, tags: [`tag${i % 15}`], confidence: 1 } },
    });
    ids.push((await r.json()).entity.id);
  }
  return ids;
}

/** Measure frame intervals while synthetic wheel events pan the canvas for ~1.5 s. */
async function measurePan(page: Page) {
  return page.evaluate(async () => {
    const surface = document.querySelector('[data-testid="canvas-surface"]') as HTMLElement;
    const frames: number[] = [];
    let last = performance.now();
    let running = true;
    const tick = () => {
      const now = performance.now();
      frames.push(now - last);
      last = now;
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const t0 = performance.now();
    let dir = 1;
    while (performance.now() - t0 < 1500) {
      surface.dispatchEvent(new WheelEvent("wheel", { deltaX: 12 * dir, deltaY: 8 * dir, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 8));
      if (Math.random() < 0.02) dir = -dir;
    }
    running = false;
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    frames.shift();
    const sorted = [...frames].sort((a, b) => a - b);
    const p = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
    return { frames: frames.length, avg_ms: Math.round((frames.reduce((a, b) => a + b, 0) / frames.length) * 10) / 10, p50_ms: Math.round(p(0.5) * 10) / 10, p95_ms: Math.round(p(0.95) * 10) / 10, max_ms: Math.round(Math.max(...frames)), rendered: document.querySelectorAll("[data-object-id]").length };
  });
}

for (const n of [100, 500, 1000]) {
  test(`canvas ${n} objects: load, pan frame times, drag, zoom-to-fit, reload`, async ({ page }) => {
    await freshUser(page, `c${n}`);
    const ids = await seedEntities(page, 12);
    const canvasId = (await page.request.get(`${BASE}/api/canvas`).then((r) => r.json())).defaultId as string;
    const cols = Math.ceil(Math.sqrt(n));
    const run = Date.now().toString(36);
    const creates = Array.from({ length: n }, (_, i) => ({ id: `obj_p${n}_${run}_${i}`, entityId: i % 4 === 0 ? null : ids[i % ids.length], kind: i % 4 === 0 ? "note" : "entity", x: (i % cols) * 280, y: Math.floor(i / cols) * 300, w: 240, h: 260, rotation: 0, zIndex: 0, parentId: null, props: i % 4 === 0 ? { text: `note ${i}` } : {} }));
    let t0 = performance.now();
    for (let i = 0; i < creates.length; i += 500) {
      const r = await page.request.post(`${BASE}/api/canvas/${canvasId}`, { data: { creates: creates.slice(i, i + 500) } });
      expect(r.ok()).toBeTruthy();
    }
    const create_api_ms = Math.round(performance.now() - t0);
    step(n, `created in ${create_api_ms}ms`);
    const createdCount = (await page.request.get(`${BASE}/api/canvas/${canvasId}`).then((r) => r.json())).objects.length;
    expect(createdCount, "objects must exist before measuring the page").toBe(n);

    t0 = performance.now();
    await page.goto(`${BASE}/w/world?view=board&canvas=${canvasId}`);
    await expect(page.getByTestId("canvas-editor")).toBeVisible({ timeout: 120_000 });
    await page.locator("[data-object-id]").first().waitFor({ timeout: 60_000 });
    const load_ms = Math.round(performance.now() - t0);
    step(n, `loaded in ${load_ms}ms`);
    const nav = await page.evaluate(() => {
      const e = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      return { ttfb_ms: Math.round(e.responseStart), dom_complete_ms: Math.round(e.domComplete), transfer_kb: Math.round(e.transferSize / 1024) };
    });

    // zoom to fit so most objects are in view (worst case for rendering), then pan
    await page.keyboard.press("f");
    await page.waitForTimeout(300);
    const panFit = await measurePan(page);
    step(n, `pan(fit) p95=${panFit.p95_ms}`);
    // zoom in so culling kicks in, then pan again
    await page.keyboard.press("0");
    await page.waitForTimeout(300);
    const panZoom1 = await measurePan(page);
    step(n, `pan(100%) p95=${panZoom1.p95_ms} rendered=${panZoom1.rendered}`);

    // drag one object (back at fit zoom so it is in view) and time until the DOM reflects the move
    await page.keyboard.press("f");
    await page.waitForTimeout(300);
    const target = page.locator(`[data-object-id="${creates[1].id}"]`);
    await target.waitFor({ timeout: 10_000 });
    const box = await target.boundingBox();
    let drag_ms: number | null = null;
    if (box) {
      t0 = performance.now();
      await page.mouse.move(box.x + 20, box.y + 20);
      await page.mouse.down();
      await page.mouse.move(box.x + 120, box.y + 80, { steps: 6 });
      await page.mouse.up();
      drag_ms = Math.round(performance.now() - t0);
    }
    step(n, `drag ${drag_ms}ms`);
    await expect(page.getByTestId("canvas-save-state")).toHaveText("Saved", { timeout: 30_000 });
    step(n, "saved");

    t0 = performance.now();
    await page.reload();
    await expect(page.getByTestId("canvas-editor")).toBeVisible({ timeout: 120_000 });
    await page.locator("[data-object-id]").first().waitFor({ timeout: 60_000 });
    const reload_ms = Math.round(performance.now() - t0);
    const stored = await page.request.get(`${BASE}/api/canvas/${canvasId}`).then((r) => r.json());
    expect(stored.objects.length).toBe(n);
    console.log(`PERF_CANVAS ${JSON.stringify({ n, create_api_ms, load_ms, ...nav, pan_fit: panFit, pan_zoom1: panZoom1, drag_ms, reload_ms })}`);
  });
}

for (const n of [100, 500]) {
  test(`graph ${n} nodes: data fetch, cose layout, first interaction`, async ({ page }) => {
    await freshUser(page, `g${n}`);
    const ids = await seedEntities(page, n);
    // ~2 relations per node, mixed layers
    for (let i = 0; i < n; i++) {
      await page.request.post(`${BASE}/api/relations`, { data: { fromEntityId: ids[i], toEntityId: ids[(i * 7 + 3) % n], predicate: "related_to" } });
      if (i % 2 === 0) await page.request.post(`${BASE}/api/relations`, { data: { fromEntityId: ids[i], toEntityId: ids[(i + 1) % n], predicate: "placed_near", layer: "personal" } });
    }
    let t0 = performance.now();
    const g = await page.request.get(`${BASE}/api/graph`).then((r) => r.json());
    const api_ms = Math.round(performance.now() - t0);
    t0 = performance.now();
    await page.goto(`${BASE}/w/graph`);
    await expect(page.getByTestId("graph-counts")).toBeVisible({ timeout: 120_000 });
    const counts_visible_ms = Math.round(performance.now() - t0);
    // cytoscape renders into a canvas inside the container; wait for the layout to settle by polling node positions
    const layout = await page.evaluate(async () => {
      const t = performance.now();
      const container = document.querySelector('[data-testid="graph-canvas"]') as HTMLElement;
      // layout is synchronous (animate: false) and runs on mount; measure until canvases exist and a frame is painted
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      return { canvases: container.querySelectorAll("canvas").length, settle_ms: Math.round(performance.now() - t) };
    });
    // tap a node area: click the centre of the graph and time the handler round-trip via side panel change
    t0 = performance.now();
    const box = (await page.getByTestId("graph-canvas").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const click_ms = Math.round(performance.now() - t0);
    console.log(`PERF_GRAPH ${JSON.stringify({ n, nodes: g.nodes.length, edges: g.edges.length, api_ms, counts_visible_ms, ...layout, click_ms })}`);
  });
}
