/**
 * Taste ranking: put candidates from outside the archive in the order that reflects one person. Pure and seeded.
 *
 * Every kept thing is a voter. It speaks as loudly as what keeping it says (lib/engine/provenance: a hand pick more
 * than a like, a like more than a save-for-later pile), a little more loudly when kept lately.
 *   1. fit      how often, and how loudly, the person's own things carry a candidate's words and makers, and how
 *               close the candidate is to the archive as a whole
 *   2. boards   things the person placed together lend each other their words
 *   3. refusal  resemblance to what the person turned away from counts against
 *   4. mirror   the order is then built one place at a time; a voter who has already been answered counts for less,
 *               so the first places spread over the person's interests in proportion instead of repeating one
 *
 * Inputs are only the person's own things and statements. No popularity, no attention, nothing about other people.
 * The constants were set once, offline, on synthetic people (scripts/tune-taste.ts). What that showed: nearly all of
 * the gain comes from (1) and (4) and from weighing makers; boards and the maker-repeat guard did not move the score
 * there and are kept low, the first because it is the person's own link, the second so a wall does not become one
 * maker's page.
 */
export interface Ranked {
  id?: string;
  title: string;
  subtitle?: string;
  kind: string;
  tags?: string[];
  attributes: Record<string, unknown>;
}

export interface Voter extends Ranked {
  /** what keeping it says, 0..1 */
  weight: number;
  keptAt?: Date;
  boards?: string[];
}

export interface RankParams {
  /** how many of the nearest kept things a place answers (used by the mirror step) */
  neighbours: number;
  /** weight of how often the person's own things carry a candidate's words and makers */
  familiar: number;
  /** how much a shared maker counts against a shared word */
  creator: number;
  /** days after which a kept thing speaks half as loudly in the present state */
  halfLife: number;
  /** floor of that fading, so old taste never disappears */
  floor: number;
  /** how strongly words travel between things on one board */
  board: number;
  /** penalty for resembling what was turned away from */
  refusal: number;
  /** 0 = pure relevance order, 1 = pure proportional coverage */
  mirror: number;
  /** penalty for each earlier place by the same maker */
  repeat: number;
}

export const DEFAULT_PARAMS: RankParams = { familiar: 3.4, neighbours: 8, creator: 2.4, halfLife: 225, floor: 0.65, board: 0.35, refusal: 0.4, mirror: 0.63, repeat: 0.08 };

const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase();
const MAKERS = ["artist", "author", "channel", "maker", "director"] as const;
const MAKER_LISTS = ["directors", "artists", "authors"] as const;
const WORD_LISTS = ["genres", "topics"] as const;

/** The words and makers a thing carries. Makers are prefixed so a maker never collides with a word. */
export function features(t: Ranked): string[] {
  const out = new Set<string>();
  for (const tag of t.tags ?? []) {
    const w = norm(tag);
    if (w.length > 1 && !w.startsWith("#")) out.add(w);
  }
  const a = t.attributes ?? {};
  for (const k of WORD_LISTS) for (const v of Array.isArray(a[k]) ? (a[k] as unknown[]) : []) if (typeof v === "string" && v.trim().length > 1) out.add(norm(v));
  for (const k of MAKERS) if (typeof a[k] === "string" && (a[k] as string).trim().length > 1) out.add(`by:${norm(a[k] as string)}`);
  for (const k of MAKER_LISTS) for (const v of Array.isArray(a[k]) ? (a[k] as unknown[]) : []) if (typeof v === "string" && v.trim().length > 1) out.add(`by:${norm(v)}`);
  return [...out];
}

/** A title without its running number: "Quartet at the festival 2024 03" and "… 13" are one series. */
export function seriesOf(t: Ranked): string {
  const stem = norm(t.title).replace(/\.[a-z0-9]{3,4}$/, "").replace(/(?:[\s_\-–—.,#()[\]]*(?:no|vol|part|pt)?\.?\s*\d+)+[\s)\]]*$/, "");
  return `${t.kind}|${stem.length >= 6 ? stem : norm(t.title)}`;
}

/** Who a work is by, for keeping one maker from filling a wall: the maker field, else the credit under a picture. */
function byline(t: Ranked, own: string[]): string | null {
  const maker = own.find((f) => f.startsWith("by:"));
  if (maker) return maker;
  return ["image", "artwork"].includes(t.kind) && t.subtitle ? `by:${norm(t.subtitle)}` : null;
}

/** At most one of a series and `perMaker` of a maker among the first `places`; the others move behind, in order. */
function spread(order: number[], items: Ranked[], own: string[][], places: number, perMaker = 2): number[] {
  const series = new Set<string>();
  const makers = new Map<string, number>();
  const front: number[] = [];
  const held: number[] = [];
  for (const j of order) {
    if (front.length >= places) {
      held.push(j);
      continue;
    }
    const s = seriesOf(items[j]);
    const m = byline(items[j], own[j]);
    if (series.has(s) || (m && (makers.get(m) ?? 0) >= perMaker)) held.push(j);
    else {
      series.add(s);
      if (m) makers.set(m, (makers.get(m) ?? 0) + 1);
      front.push(j);
    }
  }
  return [...front, ...held];
}

type Vec = Map<string, number>;

function unit(v: Vec): Vec {
  let s = 0;
  for (const x of v.values()) s += x * x;
  if (!s) return v;
  const n = Math.sqrt(s);
  for (const [k, x] of v) v.set(k, x / n);
  return v;
}

/** Rank `candidates` for the person described by `voters`. Returns them all, best first. */
export function rankForTaste<T extends Ranked>(voters: Voter[], candidates: T[], opts: { declined?: Ranked[]; now?: Date; seed?: number; places?: number; unseen?: number; params?: Partial<RankParams> } = {}): T[] {
  const P = { ...DEFAULT_PARAMS, ...opts.params };
  const wanted = Math.min(opts.places ?? 24, candidates.length);
  const places = Math.min(candidates.length, wanted * 2);
  const now = (opts.now ?? new Date()).getTime();
  if (!candidates.length) return [];

  const voterF = voters.map(features);
  const candF = candidates.map(features);

  // rare words and makers say more than common ones
  const df = new Map<string, number>();
  for (const list of [...voterF, ...candF]) for (const f of list) df.set(f, (df.get(f) ?? 0) + 1);
  const N = voterF.length + candF.length;
  const idf = (f: string) => Math.log(1 + N / (df.get(f) ?? 1)) / Math.log(1 + N);
  const value = (f: string) => idf(f) * (f.startsWith("by:") ? P.creator : 1);

  // words that travel between things placed on one board
  const onBoard = new Map<string, Map<string, number>>();
  voters.forEach((v, i) => {
    for (const b of v.boards ?? []) {
      const m = onBoard.get(b) ?? onBoard.set(b, new Map()).get(b)!;
      for (const f of voterF[i]) m.set(f, (m.get(f) ?? 0) + 1);
    }
  });

  const loud = voters.map((v) => {
    const age = v.keptAt ? Math.max(0, (now - v.keptAt.getTime()) / 864e5) : 0;
    return Math.max(0, Math.min(1, v.weight)) * (P.floor + (1 - P.floor) * Math.pow(0.5, age / P.halfLife));
  });

  const vecs: Vec[] = voters.map((v, i) => {
    const m: Vec = new Map(voterF[i].map((f) => [f, value(f)]));
    if (P.board > 0)
      for (const b of v.boards ?? []) {
        const words = onBoard.get(b)!;
        const top = Math.max(1, ...words.values());
        for (const [f, n] of words) if (!m.has(f)) m.set(f, value(f) * P.board * (n / top));
      }
    return unit(m);
  });

  // inverted index and the whole-archive voice
  const index = new Map<string, [number, number][]>();
  const centre: Vec = new Map();
  vecs.forEach((m, i) => {
    for (const [f, x] of m) {
      (index.get(f) ?? index.set(f, []).get(f)!).push([i, x]);
      centre.set(f, (centre.get(f) ?? 0) + x * loud[i]);
    }
  });
  unit(centre);

  // how loudly the person's own things carry each word and maker
  const held = new Map<string, number>();
  voterF.forEach((list, i) => {
    for (const f of list) held.set(f, (held.get(f) ?? 0) + loud[i]);
  });
  const known = candF.map((list) => list.reduce((a, f) => a + Math.log1p(held.get(f) ?? 0) * value(f), 0) / Math.sqrt(Math.max(1, list.length)));
  const mostKnown = Math.max(1e-9, ...known);

  const declined = (opts.declined ?? []).map((d) => unit(new Map(features(d).map((f) => [f, value(f)]))));

  const refused = new Set<number>();
  const links: [number, number][][] = []; // per candidate: [voter, similarity * loudness], strongest first
  const base = candidates.map((_, j) => {
    const vec = unit(new Map(candF[j].map((f) => [f, value(f)])));
    const sim = new Map<number, number>();
    let whole = 0;
    for (const [f, x] of vec) {
      whole += x * (centre.get(f) ?? 0);
      for (const [i, y] of index.get(f) ?? []) sim.set(i, (sim.get(i) ?? 0) + x * y);
    }
    const near = [...sim].map(([i, s]) => [i, s * loud[i]] as [number, number]).sort((a, b) => b[1] - a[1]).slice(0, P.neighbours);
    links.push(near);
    let against = 0;
    for (const d of declined) {
      let s = 0;
      for (const [f, x] of vec) s += x * (d.get(f) ?? 0);
      against = Math.max(against, s);
    }
    if (against > 0.35) refused.add(j);
    return whole + P.familiar * (known[j] / mostKnown) - P.refusal * against;
  });

  // the mirror: build the order one place at a time
  let state = (opts.seed ?? 1) >>> 0 || 1;
  const jitter = candidates.map(() => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state / 4294967296) * 1e-4; // only ever settles ties
  });
  const answered = new Float64Array(voters.length);
  const makers = new Map<string, number>();
  const left = new Set(candidates.map((_, j) => j));
  const order: number[] = [];
  const makerOf = (j: number) => candF[j].filter((f) => f.startsWith("by:"));
  while (order.length < places) {
    let best = -1;
    let high = -Infinity;
    for (const j of left) {
      let fresh = 0;
      let all = 0;
      for (const [i, s] of links[j]) {
        fresh += s * Math.exp(-answered[i]);
        all += s;
      }
      // the share of this candidate's support that has not been answered yet
      const open = all ? fresh / all : 0;
      let again = 0;
      for (const m of makerOf(j)) again += makers.get(m) ?? 0;
      const v = base[j] * (1 - P.mirror + P.mirror * open) - P.repeat * again + jitter[j];
      if (v > high) [high, best] = [v, j];
    }
    if (best < 0) break;
    left.delete(best);
    order.push(best);
    for (const [i, s] of links[best]) answered[i] += s * 3;
    for (const m of makerOf(best)) makers.set(m, (makers.get(m) ?? 0) + 1);
  }
  const rest = [...left].sort((a, b) => base[b] + jitter[b] - (base[a] + jitter[a]));
  const ranked = spread([...order, ...rest], candidates, candF, wanted);

  // the unseen side: a ceiling of places, at regular intervals, for things nothing the person kept speaks for. They
  // are taken in an order that depends only on the seed: no popularity, and nothing that resembles a refusal.
  const share = Math.max(0, Math.min(0.4, opts.unseen ?? 0));
  const slots = voters.length ? Math.floor(wanted * share) : 0;
  const aside = slots ? ranked.filter((j) => !refused.has(j) && !links[j].length).sort((a, b) => jitter[a] - jitter[b]).slice(0, slots) : [];
  if (!aside.length) return ranked.map((j) => candidates[j]);
  const taken = new Set(aside);
  const out = ranked.filter((j) => !taken.has(j));
  const step = Math.max(2, Math.floor(wanted / aside.length));
  aside.forEach((j, i) => out.splice(Math.min(out.length, (i + 1) * step - 1), 0, j));
  return out.map((j) => candidates[j]);
}
