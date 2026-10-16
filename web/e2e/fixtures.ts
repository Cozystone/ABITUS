/** Test account used by gate tests against a local dev server (localhost only). */
export const TEST_USER = {
  email: "gate-tester@motive.local",
  password: "motive-gate-2026!",
  displayName: "Gate Tester",
};

export const BASE_URL = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
