/**
 * Gate 4 local-model comparison: runs POST /api/insights?model=<m> for each Ollama model against one account
 * and prints the hypotheses, grounding notes and timings as JSON lines.
 * Usage: pnpm exec tsx scripts/gate4-compare.ts [model ...]  (defaults: dolphin3 llama3.1), env MOTIVE_BASE_URL, EVAL_EMAIL/EVAL_PASSWORD
 */
import { chromium } from "@playwright/test";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const EMAIL = process.env.EVAL_EMAIL ?? "eval-archive@motive.local";
const PASSWORD = process.env.EVAL_PASSWORD ?? "motive-eval-2026!";
const models = process.argv.slice(2).length ? process.argv.slice(2) : ["dolphin3", "llama3.1"];
const runs = Number(process.env.RUNS ?? 2);

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(EMAIL);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/\/w\//, { timeout: 60_000 });
  const graph = await page.request.get(`${BASE}/api/graph`).then((r) => r.json());
  const name = (id: string) => graph.nodes.find((n: { id: string }) => n.id === id)?.label ?? id;
  for (let run = 1; run <= runs; run++) {
    for (const model of models) {
      const t0 = Date.now();
      const res = await page.request.post(`${BASE}/api/insights?model=${encodeURIComponent(model)}`, { timeout: 300_000 });
      const r = await res.json();
      const created = (r.created ?? []).filter((h: { provider: string }) => h.provider !== "rules");
      console.log(
        JSON.stringify({
          model,
          run,
          ms: Date.now() - t0,
          note: r.note ?? null,
          hypotheses: created.map((h: { confidence: number; title: string; statement: string; evidence: { entityIds: string[]; note: string }[]; counterexamples: unknown[] }) => ({
            confidence: h.confidence,
            title: h.title,
            statement: h.statement,
            evidence: h.evidence.map((e) => ({ items: e.entityIds.map(name), note: e.note })),
            counterexamples: h.counterexamples.length,
          })),
        }),
      );
    }
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
