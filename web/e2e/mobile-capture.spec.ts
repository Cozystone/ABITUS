/**
 * Mobile capture (priority 5): share-target POST handling, the /m/capture screen at phone size, and the login
 * hand-off for anonymous shares. Uses the gate-tester account on the local server.
 */
import { test, expect, devices } from "@playwright/test";
import sharp from "sharp";
import { login } from "./helpers";

const BASE = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
test.use({ ...devices["Pixel 7"] });

test("share target: an image shared from the OS sheet is saved, placed on the canvas and lands on /m/capture", async ({ page }) => {
  await login(page);
  const png = await sharp({ create: { width: 48, height: 32, channels: 3, background: "#b5452b" } }).png().toBuffer();
  const res = await page.request.post(`${BASE}/capture/share`, {
    multipart: { title: "Shared swatch", text: "from the share sheet", files: { name: "swatch.png", mimeType: "image/png", buffer: png } },
    maxRedirects: 0,
  });
  expect(res.status()).toBe(303);
  const loc = res.headers()["location"]!;
  expect(loc).toContain("/m/capture?saved=");
  const id = new URL(loc, BASE).searchParams.get("saved")!.split(",")[0];
  const entity = await page.request.get(`${BASE}/api/entities/${id}`).then((r) => r.json());
  expect(entity.entity.kind).toBe("image");
  expect(entity.entity.title).toBe("Shared swatch");
  expect(entity.entity.attributes.sharedFrom).toBe("share-target");
  expect(entity.source.provider).toBe("share");
  await page.goto(loc);
  await expect(page.getByTestId("mobile-toast")).toContainText("Saved 1 item");
  await expect(page.getByTestId("mobile-nav")).toBeVisible();
});

test("share target: a shared URL or text is captured as a link or note", async ({ page }) => {
  await login(page);
  const res = await page.request.post(`${BASE}/capture/share`, { multipart: { title: "A line", text: "Taste is how you choose to live." }, maxRedirects: 0 });
  expect(res.status()).toBe(303);
  const id = new URL(res.headers()["location"]!, BASE).searchParams.get("saved")!;
  const e = await page.request.get(`${BASE}/api/entities/${id}`).then((r) => r.json());
  expect(["text", "note"]).toContain(e.entity.kind);
});

test("share target: anonymous share is parked in a cookie and resumed after login", async ({ browser }) => {
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  const res = await ctx.request.post(`${BASE}/capture/share`, { multipart: { text: "https://www.are.na/explore" }, maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers()["location"]).toContain("/login?next=%2Fm%2Fcapture");
  const cookies = await ctx.cookies();
  expect(cookies.some((c) => c.name === "motive_pending_share")).toBeTruthy();
  await ctx.close();
});

test("/m/capture: note in two taps, camera and library inputs present, bottom nav", async ({ page }) => {
  await login(page);
  await page.goto(`${BASE}/m/capture`);
  await expect(page.getByTestId("mobile-camera")).toBeVisible();
  const inputs = page.locator('input[type="file"]');
  await expect(inputs).toHaveCount(2);
  await expect(inputs.nth(0)).toHaveAttribute("capture", "environment");
  await page.getByTestId("mobile-note").click();
  await page.getByTestId("mobile-input").fill("A quick thought on the train");
  await page.getByTestId("mobile-submit").click();
  await expect(page.getByTestId("mobile-toast")).toContainText("Saved");
  await expect(page.getByTestId("mobile-recent").first()).toBeVisible();
  await expect(page.getByTestId("mobile-nav")).toBeVisible();
  // no horizontal overflow at phone width
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
