/** Runs Discover as the eval account and prints what came back by kind and source: node scripts/discover-check.mjs */
import { chromium } from "@playwright/test";
const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const b = await chromium.launch();
const page = await (await b.newContext()).newPage();
await page.goto(`${BASE}/login`);
await page.locator('input[name="email"]').fill(process.env.EVAL_EMAIL ?? "eval-archive@motive.local");
await page.locator('input[name="password"]').fill(process.env.EVAL_PASSWORD ?? "motive-eval-2026!");
await page.getByTestId("auth-login").click();
await page.waitForURL(/\/w\//, { timeout: 60000 });
const t0 = Date.now();
const r = await page.request.post(`${BASE}/api/discover`, { data: { unseenShare: 0.2 }, timeout: 90000 }).then((x) => x.json());
console.log(`${r.items?.length ?? 0} items in ${Date.now() - t0}ms`, r.note ?? "");
const by = (f) => Object.entries((r.items ?? []).reduce((m, i) => ((m[f(i)] = (m[f(i)] ?? 0) + 1), m), {})).map(([k, n]) => `${k} ${n}`).join(", ");
console.log("kinds:", by((i) => i.candidate.kind), "| sources:", by((i) => i.provider), "| roles:", by((i) => i.role));
for (const i of r.items ?? []) console.log(` ${i.role === "unseen" ? "~" : " "} ${i.candidate.kind.padEnd(8)} ${i.provider.padEnd(11)} ${i.candidate.title.slice(0, 48)}  ← ${i.evidence.detail}`);
await b.close();
