/**
 * Visual review captures (directive §16): logs in as the eval account and saves screenshots of every main screen at
 * 1440 and 390 px into docs/screenshots. Usage: pnpm exec tsx scripts/screenshots.ts
 */
import { chromium } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const EMAIL = process.env.EVAL_EMAIL ?? "eval-archive@motive.local";
const PASSWORD = process.env.EVAL_PASSWORD ?? "motive-eval-2026!";
const OUT = path.resolve(process.cwd(), "..", "docs", "screenshots");

const SCREENS: { name: string; url: string; action?: "capture" | "panel" }[] = [
  { name: "home", url: "/w/home" },
  { name: "gallery", url: "/w/world?view=gallery" },
  { name: "gallery-panel", url: "/w/world?view=gallery", action: "panel" },
  { name: "board", url: "/w/world?view=board" },
  { name: "constellation", url: "/w/world?view=constellation" },
  { name: "insights", url: "/w/world?view=insights" },
  { name: "discover", url: "/w/discover" },
  { name: "studio", url: "/w/studio" },
  { name: "import", url: "/w/import" },
  { name: "capture-modal", url: "/w/home", action: "capture" },
  { name: "landing", url: "/" },
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/login`);
    await page.locator('input[name="email"]').fill(EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /log in/i }).click();
    await page.waitForURL(/\/w\//, { timeout: 60_000 });
    for (const s of SCREENS) {
      if (s.name === "landing") {
        const anon = await browser.newContext({ viewport: { width: w, height: h } });
        const p2 = await anon.newPage();
        await p2.goto(`${BASE}/`);
        await p2.waitForTimeout(800);
        await p2.screenshot({ path: path.join(OUT, `${w}-${s.name}.png`) });
        await anon.close();
        continue;
      }
      await page.goto(`${BASE}${s.url}`);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(1200);
      if (s.action === "capture") {
        await page.getByTestId("capture-open").click().catch(async () => page.goto(`${BASE}/m/capture`));
        await page.waitForTimeout(500);
      }
      if (s.action === "panel") {
        await page.locator("[data-testid=media-card] button").first().click();
        await page.waitForTimeout(1200);
      }
      await page.screenshot({ path: path.join(OUT, `${w}-${s.name}.png`) });
      console.log(`saved ${w}-${s.name}.png`);
    }
    if (w < 768) {
      await page.goto(`${BASE}/m/capture`);
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(OUT, `${w}-mobile-capture.png`) });
      console.log(`saved ${w}-mobile-capture.png`);
    }
    await ctx.close();
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
