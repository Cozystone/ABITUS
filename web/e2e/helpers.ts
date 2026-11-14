import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_USER } from "./fixtures";

/** Register (idempotent) and log in through the real forms; returns the authenticated page. */
export async function login(page: Page): Promise<void> {
  // tests assert English labels; the product defaults to Korean
  const base = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
  await page.context().addCookies([{ name: "motive.locale", value: "en", url: base }]);
  await page.goto("/register");
  await page.getByRole("textbox").nth(0).fill(TEST_USER.displayName);
  await page.getByRole("textbox", { name: /email/i }).fill(TEST_USER.email).catch(async () => {
    await page.locator('input[name="email"]').fill(TEST_USER.email);
  });
  await page.locator('input[name="password"]').fill(TEST_USER.password);
  await page.getByRole("button", { name: /create my world|create archive/i }).click();
  await page.waitForTimeout(1500);
  if (page.url().includes("/register")) {
    // account exists → log in
    await page.goto("/login");
    await page.locator('input[name="email"]').fill(TEST_USER.email);
    await page.locator('input[name="password"]').fill(TEST_USER.password);
    await page.getByRole("button", { name: /log in/i }).click();
  }
  await expect(page).toHaveURL(/\/w\//, { timeout: 30_000 });
}

export async function api(page: Page): Promise<APIRequestContext> {
  return page.request;
}

export async function saveManual(page: Page, cand: { kind: string; title: string; year?: number; attributes?: Record<string, unknown>; tags?: string[]; worldFacts?: unknown[]; coverUrl?: string }, placeOnCanvas = false) {
  const res = await page.request.post("/api/capture/save", {
    data: { candidate: { provider: "manual", externalIds: {}, attributes: {}, confidence: 1, ...cand }, placeOnCanvas },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as { entity: { id: string; title: string; kind: string }; placed: { canvasId: string; objectId: string } | null; worldRelations: number };
}
