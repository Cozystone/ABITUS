/**
 * Checks that a provider's "connect" step leaves for the provider's own sign-in page with our client id and redirect
 * URI: node scripts/connect-check.mjs youtube. Logs in as the eval account; never completes a sign-in.
 */
import { chromium } from "@playwright/test";

const provider = process.argv[2] ?? "youtube";
const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const b = await chromium.launch();
const page = await (await b.newContext()).newPage();
await page.goto(`${BASE}/login`);
await page.locator('input[name="email"]').fill(process.env.EVAL_EMAIL ?? "eval-archive@motive.local");
await page.locator('input[name="password"]').fill(process.env.EVAL_PASSWORD ?? "motive-eval-2026!");
await page.getByTestId("auth-login").click();
await page.waitForURL(/\/w\//, { timeout: 60000 });
const cards = await page.request.get(`${BASE}/api/connect`).then((r) => r.json());
const card = (cards.providers ?? cards.cards ?? cards).find?.((c) => c.id === provider);
console.log("card:", JSON.stringify(card && { id: card.id, status: card.status, configured: card.configured }));
const res = await page.request.get(`${BASE}/api/connect/${provider}/start`, { maxRedirects: 0 });
const to = new URL(res.headers()["location"] ?? "about:blank");
console.log("status:", res.status());
console.log("goes to:", to.origin + to.pathname);
console.log("client_id set:", !!to.searchParams.get("client_id"), "| redirect_uri:", to.searchParams.get("redirect_uri"), "| scope:", to.searchParams.get("scope"));
await b.close();
