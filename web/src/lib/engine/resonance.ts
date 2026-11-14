/**
 * Resonance — how association spreads through one person's world. Pure, unit-tested.
 *
 * A thought does not jump to "similar pictures"; it travels: a film to its director, the director to another film,
 * that film to the record kept the same week, the record to a word both share. Resonance models that as a random
 * walk with restart over the person's own graph:
 *   nodes  = the things they kept, the facts around them (people, genres, places), and the words they carry (tags)
 *   edges  = facts, the person's own links, accepted interpretations, and thing–word membership
 * Starting from the seeds (what was asked, or what was just kept), activation flows along edges and keeps returning
 * to the seeds; where it settles is what the seeds bring to mind. Two properties matter:
 *   - a common word or a huge hub passes little to each neighbour (its weight is divided by how many things share
 *     it), so "film" does not connect everything to everything;
 *   - the person's own links and statements carry more than catalogue facts, and unreviewed guesses carry little.
 * Nothing outside the person's graph can enter the walk: there is no popularity prior and no global node.
 */

export interface RNode {
  id: string;
  /** "thing" results can be returned; "fact" and "word" nodes only carry activation */
  type: "thing" | "fact" | "word";
}
export interface REdge {
  a: string;
  b: string;
  w: number;
}
export interface RGraph {
  nodes: Map<string, RNode>;
  adj: Map<string, { to: string; w: number }[]>;
}

export interface RThing {
  id: string;
  isFact?: boolean;
  tags?: string[];
}
export interface RRelation {
  from: string;
  to: string;
  layer: "world" | "personal" | "interpretation";
  status: "accepted" | "proposed" | "rejected";
}

/** Edge weight by who made the link: the person > catalogue fact > accepted interpretation > unreviewed guess. */
export function relationWeight(r: RRelation): number {
  if (r.status === "rejected") return 0;
  if (r.layer === "personal") return 1.6;
  if (r.layer === "world") return 1;
  return r.status === "accepted" ? 1.3 : 0.25;
}

export function buildGraph(things: RThing[], relations: RRelation[]): RGraph {
  const nodes = new Map<string, RNode>();
  const adj = new Map<string, { to: string; w: number }[]>();
  const link = (a: string, b: string, w: number) => {
    if (w <= 0 || a === b) return;
    (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, w });
    (adj.get(b) ?? adj.set(b, []).get(b)!).push({ to: a, w });
  };
  for (const t of things) nodes.set(t.id, { id: t.id, type: t.isFact ? "fact" : "thing" });
  for (const r of relations) if (nodes.has(r.from) && nodes.has(r.to)) link(r.from, r.to, relationWeight(r));
  // words: a tag shared by few things is a strong thread, one shared by many is nearly noise (inverse frequency)
  const df = new Map<string, string[]>();
  for (const t of things) for (const tag of new Set((t.tags ?? []).map((x) => x.toLowerCase().trim()).filter(Boolean))) (df.get(tag) ?? df.set(tag, []).get(tag)!).push(t.id);
  const n = Math.max(2, things.length);
  for (const [tag, ids] of df) {
    if (ids.length < 2) continue;
    const idf = Math.log(n / ids.length) / Math.log(n); // 0..1
    if (idf <= 0.05) continue;
    const wid = `word:${tag}`;
    nodes.set(wid, { id: wid, type: "word" });
    for (const id of ids) link(id, wid, 0.9 * idf);
  }
  return { nodes, adj };
}

/**
 * Random walk with restart (personalised PageRank) by power iteration.
 * `restart` is the chance of returning to the seeds at each step: higher keeps the result close to the seeds,
 * lower lets it wander further.
 */
export function resonate(g: RGraph, seeds: Map<string, number>, opts: { restart?: number; iterations?: number } = {}): Map<string, number> {
  const restart = opts.restart ?? 0.3;
  const iterations = opts.iterations ?? 24;
  const seedSum = [...seeds.entries()].filter(([id]) => g.nodes.has(id)).reduce((a, [, w]) => a + w, 0);
  if (!seedSum) return new Map();
  const base = new Map<string, number>();
  for (const [id, w] of seeds) if (g.nodes.has(id)) base.set(id, w / seedSum);
  const out = new Map<string, number>();
  const strength = new Map<string, number>();
  for (const [id, es] of g.adj) strength.set(id, es.reduce((a, e) => a + e.w, 0));
  let p = new Map(base);
  for (let it = 0; it < iterations; it++) {
    const next = new Map<string, number>();
    for (const [id, mass] of p) {
      const es = g.adj.get(id);
      const s = strength.get(id) ?? 0;
      if (!es || !s) continue; // dangling mass returns to the seeds below
      // weights are absolute up to 1: a node whose links are all weak passes only that much on and the rest of its
      // activation returns to the seeds — a single unreviewed guess must not become a strong path just by being alone
      const div = Math.max(s, 1);
      for (const e of es) next.set(e.to, (next.get(e.to) ?? 0) + (1 - restart) * mass * (e.w / div));
    }
    const flowed = [...next.values()].reduce((a, v) => a + v, 0);
    const back = 1 - flowed;
    for (const [id, w] of base) next.set(id, (next.get(id) ?? 0) + back * w);
    p = next;
  }
  for (const [id, v] of p) out.set(id, v);
  return out;
}

/** The things (not facts or words) the seeds bring to mind, strongest first, seeds excluded. */
export function recall(g: RGraph, seeds: Map<string, number>, limit = 40, opts?: { restart?: number; iterations?: number }): { id: string; score: number }[] {
  const scores = resonate(g, seeds, opts);
  return [...scores.entries()]
    .filter(([id]) => !seeds.has(id) && g.nodes.get(id)?.type === "thing")
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit);
}
