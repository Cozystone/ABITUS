/**
 * Quick visual check while designing: node scripts/shot.mjs <outDir> [--w=1440] [--h=900] [--full] [--panel] [--capture] [--fresh] [--anon] [--dark] [--click=testid] [--wait=ms] name=w/path ...
 * Logs in as the eval account (Korean UI) and saves one PNG per name. Not part of the test suite.
 */
import { chromium } from "@playwright/test";

const [outDir, ...rest] = process.argv.slice(2);
const flags = Object.fromEntries(rest.filter((a) => a.startsWith("--")).map((a) => { const [k, v] = a.slice(2).split("="); return [k, v ?? "1"]; }));
// paths are given without the leading slash (Git Bash rewrites "/w/..." arguments into Windows paths)
const shots = rest.filter((a) => !a.startsWith("--")).map((a) => [a.slice(0, a.indexOf("=")), "/" + a.slice(a.indexOf("=") + 1).replace(/^\//, "")]);
const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
const w = Number(flags.w ?? 1440), h = Number(flags.h ?? 900);

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: "reduce", colorScheme: flags.dark !== undefined ? "dark" : "light" });
await ctx.addCookies([{ name: "motive.locale", value: flags.locale ?? "ko", url: BASE }]);
const page = await ctx.newPage();
if (flags.fresh !== undefined) {
  const tag = Date.now().toString(36);
  await page.goto(`${BASE}/register`);
  await page.locator('input[name="displayName"]').fill("새 사용자");
  await page.locator('input[name="email"]').fill(`fresh-${tag}@motive.local`);
  await page.locator('input[name="password"]').fill(`fresh-${tag}!x`);
  await page.getByTestId("auth-register").click();
} else if (flags.anon === undefined) {
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="email"]').fill(process.env.EVAL_EMAIL ?? "eval-archive@motive.local");
  await page.locator('input[name="password"]').fill(process.env.EVAL_PASSWORD ?? "motive-eval-2026!");
  await page.getByTestId("auth-login").click();
}
if (flags.anon === undefined) await page.waitForURL(/\/w\//, { timeout: 60000 });
for (const [name, url] of shots) {
  await page.goto(`${BASE}${url}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1300);
  if (flags.panel !== undefined) {
    await page.locator("[data-testid=media-card] button").first().click().catch(() => {});
    await page.waitForTimeout(1000);
  }
  if (flags.capture !== undefined) {
    await page.getByTestId("capture-input").click().catch(() => {});
    await page.waitForTimeout(500);
  }
  if (flags.click) {
    await page.getByTestId(flags.click).click().catch(() => {});
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(Number(flags.wait ?? 3000));
  }
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: flags.full !== undefined });
  console.log("saved", name);
}
await b.close();
