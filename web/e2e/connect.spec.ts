/**
 * Track B: connected accounts + Context Gateway, proven end-to-end against the mock provider.
 * Run with its own server: MOTIVE_MOCK_OAUTH=1 MOTIVE_DB=pglite MOTIVE_DATA_DIR=./data-connect pnpm exec next dev --port 3132
 * then MOTIVE_BASE_URL=http://localhost:3132 pnpm exec playwright test e2e/connect.spec.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { login } from "./helpers";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
test.describe.configure({ mode: "serial" });

type Job = { id: string; status: string; total: number; created: number; duplicates: number; failed: number };

async function waitDone(page: Page, id: string): Promise<Job> {
  await expect.poll(async () => (await page.request.get(`${BASE}/api/import/${id}`).then((r) => r.json())).job.status, { timeout: 60_000 }).toBe("done");
  return (await page.request.get(`${BASE}/api/import/${id}`).then((r) => r.json())).job as Job;
}

test("every provider card shows a real status; a provider without env vars says 자격 증명 필요", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/w/connect`);
  await expect(page.getByTestId("connect-page")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("이미 좋아하던 것들을 가져와 볼까?");
  const list = await page.request.get(`${BASE}/api/connect`).then((r) => r.json());
  expect(list.mock, "server must run with MOTIVE_MOCK_OAUTH=1").toBe(true);
  const ids = (list.providers as { id: string; status: string }[]).map((p) => p.id);
  for (const id of ["spotify", "youtube", "googlephotos", "pinterest", "applemusic", "mock", "instagram", "chatgpt-memory"]) {
    expect(ids).toContain(id);
    await expect(page.getByTestId(`connect-card-${id}`)).toBeVisible();
    await expect(page.getByTestId(`connect-status-${id}`)).not.toBeEmpty();
  }
  // no real credentials in this environment → the real providers must say so (and name the variables)
  const spotify = (list.providers as { id: string; status: string; envVars: string[] }[]).find((p) => p.id === "spotify")!;
  if (spotify.status === "needs_credentials") {
    await expect(page.getByTestId("connect-status-spotify")).toHaveText("자격 증명 필요");
    await expect(page.getByTestId("connect-card-spotify")).toContainText("SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET");
  } else test.info().annotations.push({ type: "note", description: "SPOTIFY env present on this server; needs_credentials path not asserted" });
  await expect(page.getByTestId("connect-status-instagram")).toHaveText("지원 안 됨");
  await expect(page.getByTestId("connect-card-instagram")).toContainText("공식 API가 없음");
  await expect(page.getByTestId("connect-status-mock")).toHaveAttribute("data-status", /ready|revoked|connected/);
  await expect(page.getByTestId("ai-tokens")).toBeVisible();
  await expect(page.getByTestId("chatgpt-status")).toContainText("준비 중 (OAuth 필요)");
});

test("mock OAuth loop: connect → Allow → connected → Sync creates entities with provider import:mock → second Sync adds 0 → Disconnect → revoked", async ({ page }) => {
  await login(page);
  // start from a disconnected state and without earlier mock entities, so counts are deterministic
  await page.request.delete(`${BASE}/api/connect/mock`);
  const before = await page.request.get(`${BASE}/api/entities?q=Mock&facts=1`).then((r) => r.json());
  for (const e of before.entities as { id: string; title: string; externalIds: Record<string, string> }[]) if (e.title.startsWith("Mock ") || e.externalIds.mock) await page.request.delete(`${BASE}/api/entities/${e.id}`);

  await page.goto(`${BASE}/w/connect`);
  await page.getByTestId("connect-start-mock").click();
  await expect(page).toHaveURL(/\/api\/connect\/mock\/authorize\?/);
  await expect(page.getByText("wants to read your library")).toBeVisible();
  await page.getByTestId("mock-allow").click();
  await expect(page).toHaveURL(/\/w\/connect/);
  await expect(page.getByTestId("connect-status-mock")).toHaveAttribute("data-status", "connected");
  await expect(page.getByTestId("connect-status-mock")).toContainText("연결됨");
  await expect(page.getByTestId("connect-notice")).toContainText("mock 연결됨");

  // first sync through the API so the job id is asserted, then through the button for the UI path
  const sync = await page.request.post(`${BASE}/api/connect/mock/sync`);
  expect(sync.ok(), await sync.text()).toBeTruthy();
  const s1 = await sync.json();
  expect(typeof s1.jobId).toBe("string");
  expect(s1.fetched).toBe(6);
  const job1 = await waitDone(page, s1.jobId);
  expect(job1).toMatchObject({ total: 6, created: 6, duplicates: 0, failed: 0 });

  const found = await page.request.get(`${BASE}/api/entities?q=Mock`).then((r) => r.json());
  const mocks = (found.entities as { id: string; title: string; kind: string; externalIds: Record<string, string> }[]).filter((e) => e.externalIds.mock);
  expect(mocks.map((e) => e.kind).sort()).toEqual(["album", "artist", "image", "music", "music", "video"]);
  const detail = await page.request.get(`${BASE}/api/entities/${mocks[0].id}`).then((r) => r.json());
  expect(detail.source.provider).toBe("import:mock");
  expect(JSON.stringify(detail.entity.attributes)).toContain("importJobId");

  // the page reflects the sync, and a second sync (button) adds nothing
  await page.reload();
  await expect(page.getByTestId("connect-status-mock")).toContainText("마지막 동기화");
  await expect(page.getByTestId("connect-lastsync-mock")).toContainText("새 항목 6개");
  await page.getByTestId("connect-sync-mock").click();
  await expect(page.getByTestId("connect-notice")).toContainText("새 항목 0개", { timeout: 30_000 });
  const list = await page.request.get(`${BASE}/api/connect`).then((r) => r.json());
  const mock = (list.providers as { id: string; account: { lastSync: { new: number; fetched: number; duplicates: number; jobId: string } } }[]).find((p) => p.id === "mock")!;
  expect(mock.account.lastSync).toMatchObject({ fetched: 6, new: 0, duplicates: 6 });
  const job2 = await waitDone(page, mock.account.lastSync.jobId);
  expect(job2).toMatchObject({ total: 0, created: 0 });
  const after = await page.request.get(`${BASE}/api/entities?q=Mock`).then((r) => r.json());
  expect((after.entities as { externalIds: Record<string, string> }[]).filter((e) => e.externalIds.mock)).toHaveLength(6);

  // disconnect → revoked, tokens gone, sync refused
  await page.getByTestId("connect-disconnect-mock").click();
  await expect(page.getByTestId("connect-status-mock")).toHaveAttribute("data-status", "revoked");
  const refused = await page.request.post(`${BASE}/api/connect/mock/sync`);
  expect(refused.status()).toBe(409);
});

test("OAuth state mismatch is rejected and Deny lands back with an error", async ({ page }) => {
  await login(page);
  const bad = await page.request.get(`${BASE}/api/connect/mock/callback?code=x&state=forged`, { maxRedirects: 0 });
  expect(bad.status()).toBe(307);
  expect(bad.headers()["location"]).toMatch(/\/w\/connect\?error=/);
  await page.goto(`${BASE}/api/connect/mock/start`);
  await page.getByTestId("mock-deny").click();
  await expect(page).toHaveURL(/\/w\/connect/);
  await expect(page.getByTestId("connect-notice")).toContainText("access_denied");
});

test("Context Gateway: token → initialize/tools/list/tools/call with an access-log row; bad token → 401", async ({ page }) => {
  await login(page);
  // make sure there is something to find
  await page.request.post(`${BASE}/api/capture/save`, { data: { candidate: { kind: "album", title: "Gateway Test Album", provider: "manual", externalIds: {}, attributes: {}, confidence: 1 } } });
  const created = await page.request.post(`${BASE}/api/ai-tokens`, { data: { name: "e2e Claude" } }).then((r) => r.json());
  expect(created.token).toMatch(/^mtv_/);
  expect(created.record.name).toBe("e2e Claude");
  const headers = { Authorization: `Bearer ${created.token}`, "Content-Type": "application/json" };

  const init = await page.request.post(`${BASE}/api/mcp`, { headers, data: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "0" } } } });
  expect(init.ok()).toBeTruthy();
  expect((await init.json()).result.serverInfo.name).toBe("motive-context-gateway");
  const note = await page.request.post(`${BASE}/api/mcp`, { headers, data: { jsonrpc: "2.0", method: "notifications/initialized" } });
  expect(note.status()).toBe(202);
  const list = await page.request.post(`${BASE}/api/mcp`, { headers, data: { jsonrpc: "2.0", id: 2, method: "tools/list" } });
  expect((await list.json()).result.tools.map((t: { name: string }) => t.name)).toContain("search_my_archive");
  const call = await page.request.post(`${BASE}/api/mcp`, { headers, data: { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_my_archive", arguments: { query: "Gateway Test" } } } });
  const result = (await call.json()).result;
  expect(result.isError).toBe(false);
  expect(result.structuredContent.count).toBeGreaterThanOrEqual(1);
  expect(result.structuredContent.items[0].title).toContain("Gateway Test Album");
  const taste = await page.request.post(`${BASE}/api/mcp`, { headers, data: { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_my_taste_context", arguments: { limit: 5 } } } });
  expect((await taste.json()).result.structuredContent.entityCount).toBeGreaterThanOrEqual(1);

  const logs = await page.request.get(`${BASE}/api/ai-tokens?logs=1`).then((r) => r.json());
  expect(logs.logs.some((l: { tool: string; tokenId: string }) => l.tool === "search_my_archive" && l.tokenId === created.record.id)).toBe(true);
  expect(logs.tokens.find((t: { id: string }) => t.id === created.record.id).lastUsedAt).toBeTruthy();

  const bad = await page.request.post(`${BASE}/api/mcp`, { headers: { Authorization: "Bearer mtv_nope", "Content-Type": "application/json" }, data: { jsonrpc: "2.0", id: 5, method: "tools/list" } });
  expect(bad.status()).toBe(401);
  expect(bad.headers()["www-authenticate"]).toContain("Bearer");
  const none = await page.request.post(`${BASE}/api/mcp`, { data: { jsonrpc: "2.0", id: 6, method: "tools/list" } });
  expect(none.status()).toBe(401);
  const get = await page.request.get(`${BASE}/api/mcp`);
  expect(get.status()).toBe(405);

  // revoke → 401
  const del = await page.request.delete(`${BASE}/api/ai-tokens?id=${created.record.id}`);
  expect(del.ok()).toBeTruthy();
  const revoked = await page.request.post(`${BASE}/api/mcp`, { headers, data: { jsonrpc: "2.0", id: 7, method: "tools/list" } });
  expect(revoked.status()).toBe(401);

  // the page lists tokens and the connector URL
  await page.goto(`${BASE}/w/connect`);
  await expect(page.getByTestId("mcp-url")).toHaveText(`${BASE}/api/mcp`);
  await page.getByTestId("ai-token-name").fill("UI token");
  await page.getByTestId("ai-token-create").click();
  await expect(page.getByTestId("ai-token-value")).toContainText("mtv_");
  await expect(page.getByTestId("ai-token-list")).toContainText("UI token");
});
