/** Test account used by gate tests against a local dev server (localhost only). */
export const TEST_USER = {
  email: "gate-tester@motive.local",
  password: "motive-gate-2026!",
  displayName: "Gate Tester",
};

/** Clean account used for the Gate 4 LLM evaluation archive (docs/GATE4-LLM-EVAL.md). */
export const EVAL_USER = {
  email: "eval-archive@motive.local",
  password: "motive-eval-2026!",
  displayName: "Eval Archive",
};

export const BASE_URL = process.env.MOTIVE_BASE_URL ?? "http://localhost:3131";
