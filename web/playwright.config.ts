import { defineConfig } from "@playwright/test";

/**
 * Gate tests run against a running dev server (pnpm dev --port 3131) or MOTIVE_BASE_URL.
 * They use the embedded PGlite database, so no external services are required except for the
 * provider-backed capture tests, which are skipped when MOTIVE_OFFLINE=1.
 */
export default defineConfig({
  testDir: "./e2e",
  // perf.spec and prod-smoke.spec are run on purpose: `pnpm exec playwright test e2e/perf.spec.ts`,
  // `MOTIVE_BASE_URL=https://… pnpm exec playwright test e2e/prod-smoke.spec.ts`
  testIgnore: process.env.MOTIVE_ALL_SPECS ? [] : ["**/perf.spec.ts", "**/prod-smoke.spec.ts"],
  timeout: 90_000,
  retries: 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: process.env.MOTIVE_BASE_URL ?? "http://localhost:3131",
    viewport: { width: 1400, height: 900 },
    trace: "retain-on-failure",
  },
});
