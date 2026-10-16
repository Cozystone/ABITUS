/**
 * Import v1 (Engine A, user-export files): upload → job → entities with provenance; re-import adds nothing;
 * enrichment identifies a known album through MusicBrainz (network) and the page shows progress.
 */
import { test, expect } from "@playwright/test";
import { login } from "./helpers";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
const bookmarks = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3>Design ${run}</H3>
  <DL><p>
    <DT><A HREF="https://example.com/${run}/a" ADD_DATE="1700000000">Import link A ${run}</A>
    <DT><A HREF="https://example.com/${run}/b" ADD_DATE="1700000001">Import link B ${run}</A>
  </DL><p>
</DL><p>`;
const letterboxd = `Date,Name,Year,Letterboxd URI\n2024-01-02,Import Film ${run},1994,https://boxd.it/${run}\n2024-01-03,Import Film Two ${run},2000,https://boxd.it/${run}2\n2024-01-03,Import Film Two ${run},2000,https://boxd.it/${run}2\n`;
const spotify = JSON.stringify({ albums: [{ artist: "Alice Coltrane", album: "Journey in Satchidananda", uri: `spotify:album:${run}` }], tracks: [], artists: [] });

async function waitDone(page: import("@playwright/test").Page, id: string) {
  await expect.poll(async () => (await page.request.get(`${BASE}/api/import/${id}`).then((r) => r.json())).job.status, { timeout: 60_000 }).toBe("done");
  return (await page.request.get(`${BASE}/api/import/${id}`).then((r) => r.json())).job as { created: number; duplicates: number; failed: number; total: number; skipped: number };
}

test("bookmarks + letterboxd import: items land with provenance; a second import creates nothing", async ({ page }) => {
  await login(page);
  const b = await page.request.post(`${BASE}/api/import`, { multipart: { source: "bookmarks", file: { name: "bookmarks.html", mimeType: "text/html", buffer: Buffer.from(bookmarks) } } });
  expect(b.ok(), await b.text()).toBeTruthy();
  const jobB = await waitDone(page, (await b.json()).job.id);
  expect(jobB).toMatchObject({ total: 2, created: 2, duplicates: 0, failed: 0 });

  const l = await page.request.post(`${BASE}/api/import`, { multipart: { source: "letterboxd", file: { name: "watched.csv", mimeType: "text/csv", buffer: Buffer.from(letterboxd) } } });
  const jobL = await waitDone(page, (await l.json()).job.id);
  expect(jobL).toMatchObject({ total: 2, created: 2, skipped: 1 });

  // provenance on the entity and its source
  const found = await page.request.get(`${BASE}/api/entities?q=${encodeURIComponent(`Import Film ${run}`)}`).then((r) => r.json());
  const film = found.entities.find((e: { title: string }) => e.title === `Import Film ${run}`);
  expect(film).toBeTruthy();
  expect(film.kind).toBe("film");
  expect(film.year).toBe(1994);
  expect(film.externalIds.letterboxd).toBe(`https://boxd.it/${run}`);
  expect(film.attributes.enrichment).toBe("pending");
  const detail = await page.request.get(`${BASE}/api/entities/${film.id}`).then((r) => r.json());
  expect(JSON.stringify(detail)).toContain("import:letterboxd");

  // idempotent
  const again = await page.request.post(`${BASE}/api/import`, { multipart: { source: "letterboxd", file: { name: "watched.csv", mimeType: "text/csv", buffer: Buffer.from(letterboxd) } } });
  const jobAgain = await waitDone(page, (await again.json()).job.id);
  expect(jobAgain).toMatchObject({ created: 0, duplicates: 2 });

  // page shows the jobs and a gallery link
  await page.goto(`${BASE}/w/import`);
  await expect(page.getByTestId("import-page")).toBeVisible();
  await expect(page.locator("[data-testid=import-job]").first()).toHaveAttribute("data-status", "done");
  await expect(page.getByTestId("import-sources")).toBeVisible();
});

test("enrichment identifies an imported album through MusicBrainz and caches its cover", async ({ page }) => {
  await login(page);
  // start clean: earlier runs (and the catalogue capture gate) may already hold this album
  const before = await page.request.get(`${BASE}/api/entities?q=${encodeURIComponent("Journey in Satchidananda")}`).then((r) => r.json());
  for (const e of before.entities as { id: string; kind: string; title: string }[]) if (e.kind === "album" && e.title === "Journey in Satchidananda") await page.request.delete(`${BASE}/api/entities/${e.id}`);
  const s = await page.request.post(`${BASE}/api/import`, { multipart: { source: "spotify", file: { name: "YourLibrary.json", mimeType: "application/json", buffer: Buffer.from(spotify) } } });
  const job = await waitDone(page, (await s.json()).job.id);
  expect(job).toMatchObject({ created: 1, duplicates: 0 });
  const list = await page.request.get(`${BASE}/api/entities?q=${encodeURIComponent("Journey in Satchidananda")}`).then((r) => r.json());
  const album = list.entities.find((e: { kind: string; title: string }) => e.kind === "album" && e.title === "Journey in Satchidananda");
  expect(album).toBeTruthy();
  // run enrichment until this album is no longer pending (MusicBrainz is rate-limited: 1 req/s)
  await expect
    .poll(
      async () => {
        await page.request.post(`${BASE}/api/import/enrich?limit=5`);
        const e = (await page.request.get(`${BASE}/api/entities/${album.id}`).then((r) => r.json())).entity;
        return e.attributes.enrichment;
      },
      { timeout: 120_000, intervals: [2000] },
    )
    .not.toBe("pending");
  const e = (await page.request.get(`${BASE}/api/entities/${album.id}`).then((r) => r.json())).entity;
  expect(e.attributes.enrichment, JSON.stringify(e.attributes)).toBe("done");
  expect(Object.keys(e.externalIds).some((k) => /mbid|musicbrainz/i.test(k))).toBe(true);
  expect(e.year).toBe(1971);
  await expect.poll(async () => ((await page.request.get(`${BASE}/api/entities/${album.id}`).then((r) => r.json())).entity.coverUrl as string | null) ?? "", { timeout: 30_000 }).toMatch(/^\/api\/files\//);
});
