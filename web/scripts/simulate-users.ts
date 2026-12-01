/**
 * Thousands of synthetic people, each ranked by every rule, measured against their hidden taste. In memory only:
 * no network, no database, no model, no accounts. From web/:
 *   pnpm simulate:users [--users=3000] [--seed=9001] [--hard]
 * --hard uses a harsher world than the one the constants were tuned on (more missing and wrong metadata).
 */
import { evaluate, mean, type Scores } from "../src/lib/sim/evaluate";
import { homeNow, oracle, overlap, random, tasteRank, walkAll, wallAfter, wallBefore } from "../src/lib/sim/rankers";
import { makeWorld, type Person } from "../src/lib/sim/world";

const arg = (name: string, fallback: number) => Number(process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? fallback);
const users = arg("users", 3000);
const seed = arg("seed", 9001);
const hard = process.argv.includes("--hard");
const world = makeWorld(hard ? { seed, topics: 80, untagged: 0.45, wrongTags: 0.18, noCreator: 0.5, idiosyncrasy: 0.4 } : { seed });

const rules: [string, (p: Person, s: number) => ReturnType<typeof random>][] = [
  ["random", random],
  ["home now", (p, s) => homeNow(p, s)],
  ["home walk, no noise", (p, s) => homeNow(p, s, false)],
  ["walk + imports", walkAll],
  ["word overlap", overlap],
  ["taste rank", (p, s) => tasteRank(p, s)],
  ["HOME WALL before", wallBefore],
  ["HOME WALL after", (p, s) => wallAfter(p, s)],
  ["  after, no unseen", (p, s) => wallAfter(p, s, 0)],
  ["ceiling (truth)", (p) => oracle(p)],
];

const results = new Map<string, Map<string, Scores[]>>(rules.map(([n]) => [n, new Map()]));
const time = new Map<string, number>();
const counts = new Map<string, number>();
const started = Date.now();
for (let i = 0; i < users; i++) {
  const p = world.person(i);
  counts.set(p.profile, (counts.get(p.profile) ?? 0) + 1);
  for (const [name, rule] of rules) {
    const t0 = performance.now();
    const ranked = rule(p, i + 7);
    time.set(name, (time.get(name) ?? 0) + performance.now() - t0);
    const s = evaluate(p, ranked);
    for (const group of ["all", p.profile]) (results.get(name)!.get(group) ?? results.get(name)!.set(group, []).get(group)!).push(s);
  }
}

const pct = (v: number) => `${(100 * v).toFixed(1).padStart(5)}`;
console.log(`${users} people, seed ${seed}${hard ? ", harsher world" : ""}, top 12 of 160 candidates, ${((Date.now() - started) / 1000).toFixed(0)} s`);
console.log(`archives: ${[...counts].map(([k, v]) => `${k} ${v}`).join(", ")}\n`);
console.log(`${"rule".padEnd(22)} nDCG  hit%  cover  drift astray   ms`);
for (const [name] of rules) {
  const m = mean(results.get(name)!.get("all")!);
  console.log(`${name.padEnd(22)}${pct(m.ndcg)} ${pct(m.hit)} ${pct(m.coverage)} ${pct(m.drift)} ${pct(m.astray)} ${(time.get(name)! / users).toFixed(1).padStart(5)}`);
}
console.log("\nnDCG by how the archive was built");
const groups = ["cold", "hand", "mixed", "import"];
console.log(`${"rule".padEnd(22)}${groups.map((g) => g.padStart(7)).join("")}`);
for (const [name] of rules) console.log(`${name.padEnd(22)}${groups.map((g) => pct(mean(results.get(name)!.get(g) ?? []).ndcg).padStart(7)).join("")}`);
