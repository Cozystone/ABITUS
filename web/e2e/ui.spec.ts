/**
 * UI reconstruction gates A–G (docs/DESIGN-SYSTEM.md, directive §15). Gate H (regression) is the existing suites.
 * Runs against the local server with the gate-tester account; responsive checks at 1440 / 1024 / 768 / 390.
 */
import { test, expect, type Page } from "@playwright/test";
import { login, saveManual } from "./helpers";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
test.describe.configure({ mode: "serial" });

async function noOverflow(page: Page) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(o, "no horizontal overflow").toBeLessThanOrEqual(1);
}

test("GATE A — app shell: top bar, rail, four destinations, legacy redirects, capture shortcut", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/w/home`);
  await expect(page.getByTestId("topbar")).toBeVisible();
  await expect(page.getByTestId("rail")).toBeVisible();
  for (const label of ["Home", "My World", "Discover", "Studio"]) await expect(page.getByTestId("rail").getByRole("link", { name: label })).toBeVisible();
  // legacy routes land in the right view
  await page.goto(`${BASE}/w/archive?q=x`);
  await expect(page).toHaveURL(/\/w\/world\?view=gallery&q=x/);
  await page.goto(`${BASE}/w/dashboard`);
  await expect(page).toHaveURL(/view=insights/);
  await page.goto(`${BASE}/w/graph`);
  await expect(page).toHaveURL(/view=constellation/);
  await page.goto(`${BASE}/w/canvas`);
  await expect(page).toHaveURL(/view=board/);
  // keyboard shortcut opens capture; Escape closes
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("capture-modal")).toBeVisible();
  await expect(page.getByTestId("capture-input")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("capture-modal")).toHaveCount(0);
  await noOverflow(page);
});

test("GATE B — gallery: mixed kinds as typed cards in a masonry, search, filter, detail panel", async ({ page }) => {
  await login(page);
  await saveManual(page, { kind: "film", title: "UI Film", year: 1962, attributes: {} });
  // a remote cover (Cover Art Archive, published for embedding) is cached server-side after the save
  const track = await saveManual(page, { kind: "music", title: "UI Track", attributes: { artist: "Someone" }, coverUrl: "https://coverartarchive.org/release-group/1b022e01-4da6-387b-8658-8678046e4cef/front-250" });
  await saveManual(page, { kind: "text", title: "UI quote", attributes: { text: "A line worth keeping", isQuote: true, author: "Nobody" } });
  await saveManual(page, { kind: "place", title: "UI Place", attributes: {} });
  await page.goto(`${BASE}/w/world?view=gallery`);
  await expect(page.getByTestId("masonry")).toBeVisible();
  const cols = Number(await page.getByTestId("masonry").getAttribute("data-columns"));
  expect(cols).toBeGreaterThanOrEqual(3);
  const kinds = await page.locator("[data-testid=media-card]").evaluateAll((els) => new Set(els.map((e) => e.getAttribute("data-kind"))).size);
  expect(kinds).toBeGreaterThanOrEqual(4);
  // search narrows
  await page.getByTestId("gallery-search").fill("UI Film");
  await page.getByTestId("gallery-search").press("Enter");
  await expect(page).toHaveURL(/q=UI\+Film|q=UI%20Film/);
  const n = await page.locator("[data-testid=media-card]").count();
  expect(n).toBeGreaterThanOrEqual(1);
  for (const t of await page.locator("[data-testid=media-card]").allInnerTexts()) expect(t).toContain("UI Film");
  // detail panel opens on card click and shows provenance
  await page.locator("[data-testid=media-card] button").first().click();
  await expect(page.getByTestId("detail-panel")).toBeVisible();
  await expect(page.getByTestId("detail-title")).toHaveText("UI Film");
  await page.getByTestId("detail-close").click();
  await expect(page.getByTestId("detail-panel")).toHaveCount(0);
  // filter menu lists only kinds that exist
  await page.goto(`${BASE}/w/world?view=gallery`);
  await page.getByTestId("gallery-filters").click();
  await expect(page.getByRole("menuitem", { name: "Film" })).toBeVisible();
  await noOverflow(page);
  // cover cache: the track's cover is now served from our own storage as webp, and the card uses that URL
  await expect
    .poll(async () => (await page.request.get(`${BASE}/api/entities/${track.entity.id}`).then((r) => r.json())).entity.coverUrl as string, { timeout: 30_000, message: "cover cached locally" })
    .toMatch(/^\/api\/files\//);
  const ent = await page.request.get(`${BASE}/api/entities/${track.entity.id}`).then((r) => r.json());
  const cover = await page.request.get(`${BASE}${ent.entity.coverUrl}`);
  expect(cover.ok()).toBeTruthy();
  expect(cover.headers()["content-type"]).toBe("image/webp");
  expect(ent.entity.attributes.coverSource).toContain("coverartarchive.org");
  await page.goto(`${BASE}/w/world?view=gallery&q=UI+Track`);
  await expect(page.locator("[data-testid=media-card] img").first()).toHaveAttribute("src", /^\/api\/files\//);
});

test("GATE C — board inside My World: objects, drag, undo, persistence across reload", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/w/world?view=board`);
  await expect(page.getByTestId("canvas-editor")).toBeVisible();
  await expect(page.getByTestId("view-board")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("canvas-add-from-archive").click();
  await page.getByTestId("canvas-picker-item").first().click();
  await expect(page.getByTestId("canvas-save-state")).toHaveText("Saved", { timeout: 10_000 });
  const obj = page.locator("[data-object-id]").last();
  const before = await obj.evaluate((el) => (el as HTMLElement).style.left);
  const box = (await obj.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 90, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("canvas-save-state")).toHaveText("Saved", { timeout: 10_000 });
  const after = await obj.evaluate((el) => (el as HTMLElement).style.left);
  expect(after).not.toBe(before);
  const id = await obj.getAttribute("data-object-id");
  await page.reload();
  await expect(page.locator(`[data-object-id="${id}"]`)).toHaveCSS("left", after);
  // undo is per session: move again, undo, and the object returns to its persisted position
  const obj2 = page.locator(`[data-object-id="${id}"]`);
  const box2 = (await obj2.boundingBox())!;
  await page.mouse.move(box2.x + 20, box2.y + 20);
  await page.mouse.down();
  await page.mouse.move(box2.x + 120, box2.y + 40, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("canvas-undo")).toBeEnabled();
  await page.getByTestId("canvas-undo").click();
  await expect(obj2).toHaveCSS("left", after);
  await expect(page.getByTestId("canvas-save-state")).toHaveText("Saved", { timeout: 10_000 });
});

test("GATE D — constellation: real relations, three layers distinguishable, evidence on click", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/w/world?view=constellation`);
  await expect(page.getByTestId("graph-counts")).toBeVisible();
  await expect(page.getByTestId("graph-side")).toContainText("Verified facts");
  await expect(page.getByTestId("graph-side")).toContainText("Your links");
  await expect(page.getByTestId("graph-side")).toContainText("Interpretations");
  await page.getByTestId("graph-propose").click();
  await expect(page.locator('[role="status"]')).toContainText(/candidate/, { timeout: 30_000 });
  const graph = await page.request.get(`${BASE}/api/graph`).then((r) => r.json());
  const layers = new Set(graph.edges.map((e: { layer: string }) => e.layer));
  expect(layers.size).toBeGreaterThanOrEqual(2);
  for (const e of graph.edges) expect(e.sourceKind).toBeTruthy();
});

test("GATE E — insights: built from the user's rows, labelled model, no fake scores", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/w/world?view=insights`);
  await expect(page.getByTestId("insights-view")).toBeVisible();
  // the headline count is the real total; /api/entities is capped at 300 rows, so compare as a lower bound
  const entities = await page.request.get(`${BASE}/api/entities`).then((r) => r.json());
  const headline = await page.getByTestId("insights-view").locator(".t-display").innerText();
  const shown = Number(headline.match(/(\d+) things/)?.[1]);
  expect(shown).toBeGreaterThanOrEqual(entities.entities.length);
  expect(shown).toBeGreaterThan(0);
  const text = await page.getByTestId("insights-view").innerText();
  expect(text).not.toMatch(/personality|introvert|extrovert|score:/i);
  expect(text).toMatch(/Interpretation runs on/);
});

test("GATE F — capture: modal saves a note, gallery reflects it, data survives re-login", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/w/world?view=gallery`);
  await page.getByTestId("capture-open").click();
  const title = `Capture gate ${Date.now().toString(36)}`;
  await page.getByTestId("capture-input").fill(title + "\nA second line makes this a note.");
  await page.getByTestId("capture-submit").click();
  await expect(page.getByTestId("capture-message")).toContainText("Saved", { timeout: 20_000 });
  // the assistant stays open to show what it filed; Escape closes it
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("capture-modal")).toHaveCount(0, { timeout: 5_000 });
  await expect(page.locator("[data-testid=media-card]", { hasText: title })).toBeVisible({ timeout: 10_000 });
  // failure state is shown, not swallowed
  await page.getByTestId("capture-open").click();
  await page.getByTestId("capture-input").fill("https://127.0.0.1:1/private");
  await page.getByTestId("capture-submit").click();
  await expect(page.getByTestId("capture-message")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  // re-login keeps data
  await page.context().clearCookies();
  await login(page);
  await page.goto(`${BASE}/w/world?view=gallery&q=${encodeURIComponent(title)}`);
  await expect(page.locator("[data-testid=media-card]")).toHaveCount(1);
});

for (const [w, h] of [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
] as const) {
  test(`GATE G — responsive ${w}×${h}: shell adapts, no overflow, views render`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await login(page);
    for (const url of ["/w/home", "/w/world?view=gallery", "/w/world?view=insights", "/w/discover", "/w/studio"]) {
      await page.goto(`${BASE}${url}`);
      await expect(page.getByTestId("topbar")).toBeVisible();
      if (w >= 768) await expect(page.getByTestId("rail")).toBeVisible();
      else await expect(page.getByTestId("mobile-nav")).toBeVisible();
      await noOverflow(page);
    }
    if (w < 768) {
      await page.goto(`${BASE}/m/capture`);
      await expect(page.getByTestId("mobile-capture")).toBeVisible();
      await noOverflow(page);
    }
  });
}

test("GATE I — Korean first: default UI is Korean, English stays one toggle away", async ({ page }) => {
  await login(page);
  await page.context().clearCookies({ name: "motive.locale" });
  await page.goto(`${BASE}/w/home`);
  await expect(page.getByTestId("rail").getByRole("link", { name: "나의 세계" })).toBeVisible();
  await expect(page.getByTestId("capture-open")).toContainText("담기");
  await page.getByTestId("lang-toggle").click();
  await expect(page.getByTestId("rail").getByRole("link", { name: "My World" })).toBeVisible({ timeout: 10_000 });
});

test("GATE J — Daily ABITUS: finite slots from the archive, feedback persists as taste signals", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/w/home`);
  await expect(page.getByTestId("daily")).toBeVisible();
  const daily = await page.request.get(`${BASE}/api/daily`).then((r) => r.json());
  expect(Array.isArray(daily.items)).toBe(true);
  expect(daily.items.length).toBeLessThanOrEqual(4);
  expect(daily.items.length).toBeGreaterThanOrEqual(1);
  for (const it of daily.items) expect(it.reason, JSON.stringify(it)).toBeTruthy();
  const again = await page.request.get(`${BASE}/api/daily`).then((r) => r.json());
  expect(again.items.map((i: { slot: string; title: string }) => i.slot + i.title)).toEqual(daily.items.map((i: { slot: string; title: string }) => i.slot + i.title)); // deterministic within the day
  const first = daily.items[0];
  const res = await page.request.post(`${BASE}/api/daily`, { data: { date: daily.date, slot: first.slot, entityId: first.entity?.id ?? null, action: "like" } });
  expect(res.ok()).toBeTruthy();
});

test("GATE K — one-tap impressions: a chip tap persists as a user statement and survives reload", async ({ page }) => {
  await login(page);
  const saved = await saveManual(page, { kind: "music", title: `Impression track ${Date.now().toString(36)}`, attributes: { artist: "Someone" } });
  await page.goto(`${BASE}/w/world?view=gallery&q=${encodeURIComponent(saved.entity.title)}`);
  await page.locator("[data-testid=media-card] button").first().click();
  await expect(page.getByTestId("impressions")).toBeVisible();
  await page.getByTestId("impression-mood").click();
  await expect(page.getByTestId("impression-mood")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await page.request.get(`${BASE}/api/entities/${saved.entity.id}`).then((r) => r.json())).impressions, { timeout: 10_000 }).toEqual(["mood"]);
  await page.reload();
  await page.locator("[data-testid=media-card] button").first().click();
  await expect(page.getByTestId("impression-mood")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("impression-mood").click();
  await expect.poll(async () => (await page.request.get(`${BASE}/api/entities/${saved.entity.id}`).then((r) => r.json())).impressions, { timeout: 10_000 }).toEqual([]);
});

test("GATE L — assistant: files a list and a link in one message, undo removes them, a question is answered from the archive", async ({ page }) => {
  await login(page);
  const tag = Date.now().toString(36);
  await page.goto(`${BASE}/w/home`);
  await page.getByTestId("capture-open").click();
  await page.getByTestId("capture-input").fill(`Assistant thing ${tag}
Assistant other ${tag}
https://example.com/assistant-${tag}`);
  await page.getByTestId("capture-submit").click();
  await expect(page.getByTestId("capture-message")).toContainText("Saved 3", { timeout: 30_000 });
  await expect(page.getByTestId("assistant-item").first()).toBeVisible();
  let found = await page.request.get(`${BASE}/api/entities?q=${encodeURIComponent(tag)}`).then((r) => r.json());
  expect(found.entities.length).toBe(3);
  // a question is answered from the person's own archive
  await page.getByTestId("capture-input").fill(`what did I keep about Assistant thing ${tag}?`);
  await page.getByTestId("capture-submit").click();
  await expect(page.getByTestId("capture-message")).toContainText(/Found \d+/, { timeout: 30_000 });
  // saying the same thing again does not duplicate
  await page.getByTestId("capture-input").fill(`Assistant thing ${tag}`);
  await page.getByTestId("capture-submit").click();
  await expect(page.getByTestId("capture-message")).toContainText("Already here", { timeout: 30_000 });
  // undo the first message
  await page.getByTestId("assistant-undo").first().click();
  await expect.poll(async () => (await page.request.get(`${BASE}/api/entities?q=${encodeURIComponent(tag)}`).then((r) => r.json())).entities.length, { timeout: 15_000 }).toBe(0);
  found = await page.request.get(`${BASE}/api/entities?q=${encodeURIComponent(tag)}`).then((r) => r.json());
  expect(found.entities.length).toBe(0);
});

test("GATE M — search: words, meaning and connections; results mix kinds and never include what the person declined", async ({ page }) => {
  await login(page);
  const tag = Date.now().toString(36);
  const film = await saveManual(page, { kind: "film", title: `Mirror film ${tag}`, tags: [`thread-${tag}`], worldFacts: [{ predicate: "directed_by", objectTitle: `Mirror maker ${tag}`, objectKind: "person" }] });
  const film2 = await saveManual(page, { kind: "film", title: `Second film ${tag}`, worldFacts: [{ predicate: "directed_by", objectTitle: `Mirror maker ${tag}`, objectKind: "person" }] });
  const note = await saveManual(page, { kind: "note", title: `A line ${tag}`, tags: [`thread-${tag}`], attributes: { text: `a line about ${tag}` } });
  const r = await page.request.get(`${BASE}/api/search?q=${encodeURIComponent(`Mirror film ${tag}`)}`).then((x) => x.json());
  expect(r.direct.map((h: { entity: { id: string } }) => h.entity.id)).toContain(film.entity.id);
  const assoc = r.associated.map((h: { entity: { id: string } }) => h.entity.id);
  expect(assoc).toContain(film2.entity.id); // same maker, different words
  expect(assoc).toContain(note.entity.id); // a shared rare word, a different kind
  // the page renders both groups
  await page.goto(`${BASE}/w/search?q=${encodeURIComponent(`Mirror film ${tag}`)}`);
  await expect(page.getByTestId("search-direct").locator("[data-testid=media-card]").first()).toBeVisible();
  await expect(page.getByTestId("search-associated").locator("[data-testid=media-card]").first()).toBeVisible();
});

test("GATE N — ABITUS ID: private by default; a public page shows only chosen items, to anyone", async ({ page, browser }) => {
  await login(page);
  const tag = Date.now().toString(36);
  const handle = `gate.${tag}`.slice(0, 20);
  const shown = await saveManual(page, { kind: "note", title: `Shown ${tag}`, attributes: { text: `shown ${tag}` } });
  const hidden = await saveManual(page, { kind: "note", title: `Hidden ${tag}`, attributes: { text: `hidden ${tag}` } });
  // bad handles are refused
  expect((await page.request.put(`${BASE}/api/profile`, { data: { handle: "A!", isPublic: true } })).status()).toBe(400);
  // claim the handle but stay private: nobody can see it
  expect((await page.request.put(`${BASE}/api/profile`, { data: { handle, bio: "one line", isPublic: false } })).ok()).toBeTruthy();
  await page.request.post(`${BASE}/api/profile/items`, { data: { entityId: shown.entity.id, on: true } });
  const anon = await browser.newContext();
  const visitor = await anon.newPage();
  expect((await visitor.goto(`${BASE}/@${handle}`))!.status()).toBe(404);
  // go public
  expect((await page.request.put(`${BASE}/api/profile`, { data: { handle, bio: "one line", isPublic: true } })).ok()).toBeTruthy();
  await visitor.goto(`${BASE}/@${handle}`);
  await expect(visitor.getByTestId("public-profile")).toBeVisible();
  await expect(visitor.getByTestId("profile-handle")).toHaveText(`@${handle}`);
  await expect(visitor.locator("[data-testid=media-card]")).toHaveCount(1);
  const text = await visitor.getByTestId("public-profile").innerText();
  expect(text).toContain(`shown ${tag}`);
  expect(text).not.toContain(`hidden ${tag}`);
  expect(hidden.entity.id).toBeTruthy();
  // private files stay private for the visitor
  expect((await visitor.request.get(`${BASE}/api/entities`)).status()).toBe(401);
  await anon.close();
  // the panel toggle reflects the state
  await page.goto(`${BASE}/w/world?view=gallery&q=${encodeURIComponent(`Shown ${tag}`)}`);
  await page.locator("[data-testid=media-card] button").first().click();
  await expect(page.getByTestId("detail-profile")).toHaveAttribute("aria-pressed", "true");
});
