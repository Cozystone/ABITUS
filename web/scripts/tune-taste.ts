/**
 * Sets the constants of lib/engine/taste-rank on synthetic people: a random search, then a closer search around the
 * best, scored on people used for nothing else. Prints the constants; copy them into DEFAULT_PARAMS by hand.
 * From web/: pnpm tune:taste [--rounds=260] [--users=500]
 */
import { evaluate, mean, objective } from "../src/lib/sim/evaluate";
import { tasteRank, votersOf } from "../src/lib/sim/rankers";
import { makeWorld, rng, type Person } from "../src/lib/sim/world";
import { DEFAULT_PARAMS, type RankParams } from "../src/lib/engine/taste-rank";

const arg = (name: string, fallback: number) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback);
const rounds = arg("rounds", 260);
const users = arg("users", 500);

// two worlds to tune on, one with thinner and noisier metadata, so the constants do not lean on clean tags
function people(seed: number, n: number): Person[] {
  const a = makeWorld({ seed });
  const b = makeWorld({ seed: seed + 1, untagged: 0.42, wrongTags: 0.14, noCreator: 0.45 });
  return Array.from({ length: n }, (_, i) => (i % 2 ? b : a).person(i));
}
const train = people(100, users);
const check = people(500, users * 3);
const voters = new Map([...train, ...check].map((p) => [p, votersOf(p)]));
const score = (set: Person[], params: RankParams) => objective(mean(set.map((p, i) => evaluate(p, tasteRank(p, i + 7, params, voters.get(p))))));

const space: Record<keyof RankParams, [number, number]> = {
  familiar: [0, 5], neighbours: [1, 20], creator: [0.5, 3.5], halfLife: [45, 900], floor: [0.05, 1], board: [0, 1], refusal: [0, 1.5], mirror: [0, 0.85], repeat: [0, 0.25],
};
const keys = Object.keys(space) as (keyof RankParams)[];
const r = rng(4242);
const fix = (k: keyof RankParams, v: number) => {
  const [lo, hi] = space[k];
  const x = Math.max(lo, Math.min(hi, v));
  return k === "neighbours" || k === "halfLife" ? Math.round(x) : Math.round(x * 100) / 100;
};
const anywhere = () => Object.fromEntries(keys.map((k) => [k, fix(k, space[k][0] + r() * (space[k][1] - space[k][0]))])) as unknown as RankParams;
const nearby = (p: RankParams, reach: number) => {
  const out = { ...p };
  for (const k of keys) if (r() < 0.35) out[k] = fix(k, p[k] + (r() * 2 - 1) * reach * (space[k][1] - space[k][0]));
  return out;
};

const tried: { params: RankParams; train: number }[] = [{ params: DEFAULT_PARAMS, train: score(train, DEFAULT_PARAMS) }];
for (let i = 0; i < rounds * 0.45; i++) {
  const params = anywhere();
  tried.push({ params, train: score(train, params) });
}
let best = [...tried].sort((a, b) => b.train - a.train)[0];
for (let i = 0; i < rounds * 0.55; i++) {
  const params = nearby(best.params, 0.25 * (1 - i / (rounds * 0.6)) + 0.03);
  const t = { params, train: score(train, params) };
  tried.push(t);
  if (t.train > best.train) best = t;
}
const finalists = [...tried].sort((a, b) => b.train - a.train).slice(0, 8).map((t) => ({ ...t, check: score(check, t.params) })).sort((a, b) => b.check - a.check);
console.log(`start  train ${tried[0].train.toFixed(4)}  check ${score(check, DEFAULT_PARAMS).toFixed(4)}`);
console.log(`best   train ${finalists[0].train.toFixed(4)}  check ${finalists[0].check.toFixed(4)}  (${tried.length} settings tried)`);
console.log(JSON.stringify(finalists[0].params));

// what each part is worth: the best setting with one part switched off, on the check people
const off: [string, Partial<RankParams>][] = [["familiar", { familiar: 0 }], ["boards", { board: 0 }], ["refusal", { refusal: 0 }], ["mirror", { mirror: 0 }], ["maker repeat", { repeat: 0 }], ["recency", { floor: 1 }], ["maker weight", { creator: 1 }]];
console.log("\nwithout            change in score   nDCG  cover  drift");
const full = mean(check.map((p, i) => evaluate(p, tasteRank(p, i + 7, finalists[0].params, voters.get(p)))));
for (const [name, change] of off) {
  const m = mean(check.map((p, i) => evaluate(p, tasteRank(p, i + 7, { ...finalists[0].params, ...change }, voters.get(p)))));
  const d = (a: number, b: number) => `${a - b >= 0 ? "+" : ""}${(100 * (a - b)).toFixed(2)}`;
  console.log(`${name.padEnd(26)}${d(objective(m), objective(full)).padStart(7)} ${d(m.ndcg, full.ndcg).padStart(8)} ${d(m.coverage, full.coverage).padStart(6)} ${d(m.drift, full.drift).padStart(6)}`);
}
