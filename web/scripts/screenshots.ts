/**
 * Visual review captures (directive §16/§22): logs in as the eval account and saves screenshots of every main screen at
 * 1560 / 1440 / 1024 / 768 / 390 px into docs/screenshots, plus a fresh account's first screens (sample world).
 * Usage: pnpm exec tsx scripts/screenshots.ts   (env MOTIVE_LOCALE=en for the English UI)
 */
import { chromium, type Browser, type Page } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const EMAIL = process.env.EVAL_EMAIL ?? "eval-archive@motive.local";
const PASSWORD = process.env.EVAL_PASSWORD ?? "motive-eval-2026!";
const LOCALE = process.env.MOTIVE_LOCALE ?? "ko";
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
  { name: "connect", url: "/w/connect" },
  { name: "capture-modal", url: "/w/home", action: "capture" },
  { name: "landing", url: "/" },
];
const WIDTHS: [number, number][] = [
  [1560, 960],
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
];
/** Only the key screens at the secondary widths; everything at 1440 and 390. */
const FULL = new Set([1440, 390]);
const KEY = new Set(["home", "gallery", "board", "constellation", "connect"]);

async function login(page: Page, email: string, password: string, register = false) {
  await page.context().addCookies([{ name: "motive.locale", value: LOCALE, url: BASE }]);
  if (register) {
    await page.goto(`${BASE}/register`);
    await page.locator('input[name="displayName"]').fill("새 사용자");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.getByTestId("auth-register").click();
  } else {
    await page.goto(`${BASE}/login`);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await page.getByTestId("auth-login").click();
  }
  await page.waitForURL(/\/w\//, { timeout: 60_000 });
}

async function shoot(page: Page, name: string, w: number) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, `${w}-${name}.png`) });
  console.log(`saved ${w}-${name}.png`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser: Browser = await chromium.launch();
  for (const [w, h] of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await login(page, EMAIL, PASSWORD);
    for (const s of SCREENS) {
      if (!FULL.has(w) && !KEY.has(s.name)) continue;
      if (s.name === "landing") {
        const anon = await browser.newContext({ viewport: { width: w, height: h } });
        const p2 = await anon.newPage();
        await p2.context().addCookies([{ name: "motive.locale", value: LOCALE, url: BASE }]);
        await p2.goto(`${BASE}/`);
        await shoot(p2, s.name, w);
        await anon.close();
        continue;
      }
      await page.goto(`${BASE}${s.url}`);
      if (s.action === "capture") {
        await page.getByTestId("capture-input").click().catch(async () => page.goto(`${BASE}/m/capture`));
        await page.waitForTimeout(500);
      }
      if (s.action === "panel") {
        await page.waitForTimeout(800);
        await page.locator("[data-testid=media-card] button").first().click();
        await page.waitForTimeout(1200);
      }
      await shoot(page, s.name, w);
    }
    if (w < 768) {
      await page.goto(`${BASE}/m/capture`);
      await shoot(page, "mobile-capture", w);
    }
    await ctx.close();
  }
  // a brand-new account: sample world on gallery and home, at desktop and phone
  const tag = Date.now().toString(36);
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await login(page, `fresh-${tag}-${w}@motive.local`, `fresh-${tag}!x`, true);
    for (const [name, url] of [
      ["fresh-home", "/w/home"],
      ["fresh-gallery", "/w/world?view=gallery"],
      ["fresh-board", "/w/world?view=board"],
    ] as const) {
      await page.goto(`${BASE}${url}`);
      await shoot(page, name, w);
    }
    await ctx.close();
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
