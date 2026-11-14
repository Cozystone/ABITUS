/**
 * Production smoke test — runs against MOTIVE_BASE_URL (e.g. https://motive-blue.vercel.app).
 * Creates ONE unique throwaway account per run and exercises: register → upload image (Blob) → capture text →
 * canvas object creation, real drag, zoom → reload → exact restore → entity page → delete.
 * It never touches other accounts' data. Run: MOTIVE_BASE_URL=https://motive-blue.vercel.app pnpm exec playwright test e2e/prod-smoke.spec.ts
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const RUN = `${Date.now().toString(36)}`;
const USER = { email: `smoke-${RUN}@motive.local`, password: `smoke-${RUN}-pass!`, name: `Smoke ${RUN}` };

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

test("production smoke: register, upload to Blob, capture, canvas edit, reload restore", async ({ page }) => {
  const t: Record<string, number> = {};
  const mark = (k: string, t0: number) => (t[k] = Math.round(performance.now() - t0));

  await page.context().addCookies([{ name: "motive.locale", value: "en", url: BASE }]);
  let t0 = performance.now();
  await page.goto(`${BASE}/register`);
  await page.locator('input[name="displayName"]').fill(USER.name);
  await page.locator('input[name="email"]').fill(USER.email);
  await page.locator('input[name="password"]').fill(USER.password);
  await page.getByRole("button", { name: /create my world|create archive/i }).click();
  await expect(page).toHaveURL(/\/w\/archive/, { timeout: 60_000 });
  mark("register_ms", t0);

  const status = await page.request.get(`${BASE}/api/status`).then((r) => r.json());
  expect(status.ok).toBe(true);

  // image upload → Blob (in production) / fs (locally)
  t0 = performance.now();
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "#2f4f8f";
    g.fillRect(0, 0, 320, 200);
    g.fillStyle = "#f4f1ea";
    g.font = "28px serif";
    g.fillText("ABITUS smoke", 40, 110);
    return c.toDataURL("image/png");
  });
  const up = await page.request.post(`${BASE}/api/capture/upload`, {
    multipart: { file: { name: "smoke.png", mimeType: "image/png", buffer: Buffer.from(dataUrl.split(",")[1], "base64") }, title: "Smoke image", placeOnCanvas: "true" },
  });
  expect(up.ok(), await up.text()).toBeTruthy();
  const upJ = await up.json();
  mark("upload_ms", t0);
  t0 = performance.now();
  const img = await page.request.get(`${BASE}${upJ.entity.coverUrl}`);
  expect(img.ok()).toBeTruthy();
  expect(img.headers()["content-type"]).toBe("image/webp");
  mark("image_fetch_ms", t0);

  // text capture through the API (no external providers → deterministic)
  const quote = await page.request.post(`${BASE}/api/capture/resolve`, { data: { input: '"Smoke test quote" — ABITUS' } }).then((r) => r.json());
  const saved = await page.request.post(`${BASE}/api/capture/save`, { data: { candidate: quote.candidates[0], placeOnCanvas: true } }).then((r) => r.json());
  expect(saved.entity.kind).toBe("text");

  // canvas: load, drag the uploaded image object, zoom, reload, compare
  const canvasId = upJ.placed.canvasId as string;
  t0 = performance.now();
  await page.goto(`${BASE}/w/world?view=board&canvas=${canvasId}`);
  await expect(page.getByTestId("canvas-editor")).toBeVisible({ timeout: 60_000 });
  mark("canvas_load_ms", t0);
  // drag the most recently placed object (the text card): it is topmost in DOM order, so the pointer cannot hit another card
  const obj = page.locator(`[data-object-id="${saved.placed.objectId}"]`);
  await expect(obj).toBeVisible();
  await expect(page.locator(`[data-object-id="${upJ.placed.objectId}"]`)).toBeVisible(); // Blob-backed image card renders
  const before = await obj.evaluate((el) => (el as HTMLElement).style.left);
  // Over a real network the board's client code can hydrate after the first paint; a drag that starts before that
  // is ignored (as it would be for a user), so retry the gesture until the object moves.
  let after = before;
  for (let attempt = 0; attempt < 5 && after === before; attempt++) {
    const box = (await obj.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 30);
    await page.mouse.down();
    await page.mouse.move(box.x + 230, box.y + 130, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    after = await obj.evaluate((el) => (el as HTMLElement).style.left);
  }
  await page.keyboard.press("=");
  await expect(page.getByTestId("canvas-zoom")).toHaveText("200%");
  await expect(page.getByTestId("canvas-save-state")).toHaveText("Saved", { timeout: 15_000 });
  after = await obj.evaluate((el) => (el as HTMLElement).style.left);
  expect(after).not.toBe(before);

  t0 = performance.now();
  await page.reload();
  await expect(page.getByTestId("canvas-editor")).toBeVisible({ timeout: 60_000 });
  mark("canvas_reload_ms", t0);
  await expect(page.getByTestId("canvas-zoom")).toHaveText("200%");
  const restored = await page.locator(`[data-object-id="${saved.placed.objectId}"]`).evaluate((el) => (el as HTMLElement).style.left);
  expect(restored).toBe(after);
  const data = await page.request.get(`${BASE}/api/canvas/${canvasId}`).then((r) => r.json());
  expect(data.objects.length).toBe(2);

  // entity page renders the Blob-served image, then delete cleans up
  await page.goto(`${BASE}/w/entity/${upJ.entity.id}`);
  await expect(page.getByTestId("entity-title")).toHaveText("Smoke image");
  const del = await page.request.delete(`${BASE}/api/entities/${upJ.entity.id}`);
  expect(del.ok()).toBeTruthy();
  const gone = await page.request.get(`${BASE}/api/entities/${upJ.entity.id}`);
  expect(gone.status()).toBe(404);

  console.log(`PROD_SMOKE_TIMINGS ${JSON.stringify({ base: BASE, db: status.db.driver, ...t })}`);
});
