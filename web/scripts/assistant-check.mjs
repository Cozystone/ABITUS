/** Asks the assistant a few questions as the eval account and prints what it said: node scripts/assistant-check.mjs */
import { chromium } from "@playwright/test";
const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const b = await chromium.launch();
const ctx = await b.newContext();
await ctx.addCookies([{ name: "motive.locale", value: "ko", url: BASE }]);
const page = await ctx.newPage();
await page.goto(`${BASE}/login`);
await page.locator('input[name="email"]').fill(process.env.EVAL_EMAIL ?? "eval-archive@motive.local");
await page.locator('input[name="password"]').fill(process.env.EVAL_PASSWORD ?? "motive-eval-2026!");
await page.getByTestId("auth-login").click();
await page.waitForURL(/\/w\//, { timeout: 60000 });
const status = await page.request.get(`${BASE}/api/status`).then((r) => r.json());
console.log("assistant:", JSON.stringify(status.ai.assistant));
const ideas = await page.request.get(`${BASE}/api/assistant`).then((r) => r.json());
console.log("ideas:", JSON.stringify(ideas.suggestions));
for (const message of process.argv.slice(2).length ? process.argv.slice(2) : ideas.suggestions.slice(0, 3)) {
  const t0 = Date.now();
  const r = await page.request.post(`${BASE}/api/assistant`, { data: { message } }).then((x) => x.json());
  console.log(`\nQ: ${message}\n  ${Date.now() - t0}ms · ${r.intent} · saved ${r.saved?.length ?? 0} · found ${r.answer?.length ?? 0} · steps ${JSON.stringify(r.steps ?? [])} · ${r.model ?? "no model"}\n  ${r.text ?? "(no spoken answer)"}\n  ${(r.answer ?? []).slice(0, 5).map((e) => e.title).join(" / ")}`);
}
await b.close();
