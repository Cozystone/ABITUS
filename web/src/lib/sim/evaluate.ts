/**
 * How well a ranking served one synthetic person. All measures look at the first `k` of the ranking.
 *   ndcg      relevance, with higher places counting more (1 = the best possible order)
 *   hit       share of shown works that touch a current interest
 *   coverage  share of the person's real interests (weight at least 0.12) that appear at all
 *   drift     distance between the interest mix shown and the person's own mix (0 = a perfect mirror)
 *   astray    share of shown works that touch none of their interests
 */
import type { Person, Work } from "./world";

export interface Scores {
  ndcg: number;
  hit: number;
  coverage: number;
  drift: number;
  astray: number;
}

export function evaluate(person: Person, ranked: Work[], k = 12): Scores {
  const shown = ranked.slice(0, k);
  const gain = (list: number[]) => list.reduce((a, g, i) => a + g / Math.log2(i + 2), 0);
  const ideal = gain([...person.relevance.values()].sort((a, b) => b - a).slice(0, k));
  const ndcg = ideal ? gain(shown.map((w) => person.relevance.get(w.id) ?? 0)) / ideal : 0;
  const got = new Map<number, number>();
  let hit = 0;
  for (const w of shown) {
    const own = w.truth.filter(([t]) => person.now.has(t));
    if (own.length) hit++;
    for (const [t, share] of own) got.set(t, (got.get(t) ?? 0) + share);
  }
  const main = [...person.now].filter(([, v]) => v >= 0.12).map(([t]) => t);
  const coverage = main.length ? main.filter((t) => (got.get(t) ?? 0) > 0).length / main.length : 1;
  const total = [...got.values()].reduce((a, b) => a + b, 0);
  let drift = 1;
  if (total) {
    drift = 0;
    for (const [t, v] of person.now) drift += Math.abs((got.get(t) ?? 0) / total - v);
    drift /= 2;
  }
  return { ndcg, hit: shown.length ? hit / shown.length : 0, coverage, drift, astray: shown.length ? 1 - hit / shown.length : 1 };
}

export function mean(list: Scores[]): Scores {
  const out: Scores = { ndcg: 0, hit: 0, coverage: 0, drift: 0, astray: 0 };
  for (const s of list) for (const key of Object.keys(out) as (keyof Scores)[]) out[key] += s[key] / (list.length || 1);
  return out;
}

/** One number for tuning: being relevant, covering the whole person, and keeping their proportions. */
export const objective = (s: Scores) => s.ndcg + 0.35 * s.coverage - 0.35 * s.drift;
