/**
 * Trends — how the person's keeping has been moving. Pure, unit-tested; the charter is docs/ENGINE.md.
 *
 * Two windows by the day things were kept (lib/engine/provenance.ts): the recent one and the stretch before it.
 * For every thread (a word, a maker, a kind) the share of what was kept in each window is compared:
 *   rising — a clearly larger share lately, or something that was not there before
 *   fading — was a real part of the earlier stretch and has all but stopped
 * A thing counts by what keeping it says (a like more than a pile), so a burst of saved-for-later does not read as
 * a change of taste. It describes; nothing is ranked by it to bring the person back.
 */
import type { Thing } from "./mirror";

const DAY = 864e5;

export interface Trend {
  /** "word:jazz", "kind:music" */
  key: string;
  label: string;
  type: "word" | "kind";
  /** share of the recent window, 0..1 */
  recent: number;
  /** share of the window before it, 0..1 */
  before: number;
  /** was not there before at all */
  fresh: boolean;
  /** the recent things on this thread (for rising), the earlier ones (for fading); newest first */
  ids: string[];
}

export interface Trends {
  rising: Trend[];
  fading: Trend[];
  /** how many things each window holds; with too few in either, nothing is claimed */
  recentCount: number;
  beforeCount: number;
}

export function trends(things: Thing[], now: Date, opts: { recentDays?: number; beforeDays?: number; max?: number; skip?: Set<string> } = {}): Trends {
  const recentDays = opts.recentDays ?? 30;
  const beforeDays = opts.beforeDays ?? 180;
  const max = opts.max ?? 5;
  const t1 = now.getTime() - recentDays * DAY;
  const t0 = t1 - beforeDays * DAY;
  const recent = things.filter((t) => t.createdAt && t.createdAt.getTime() >= t1 && t.createdAt.getTime() <= now.getTime());
  const before = things.filter((t) => t.createdAt && t.createdAt.getTime() >= t0 && t.createdAt.getTime() < t1);
  const out: Trends = { rising: [], fading: [], recentCount: recent.length, beforeCount: before.length };
  if (recent.length < 4 || before.length < 4) return out;

  const threads = (t: Thing): { key: string; label: string; type: "word" | "kind" }[] => {
    const seen = new Set<string>();
    const list: { key: string; label: string; type: "word" | "kind" }[] = [{ key: `kind:${t.kind}`, label: t.kind, type: "kind" }];
    for (const raw of [...(t.tags ?? []), ...(t.facets ?? [])]) {
      const w = raw.toLowerCase().trim();
      if (!w || seen.has(w) || opts.skip?.has(w)) continue;
      seen.add(w);
      list.push({ key: `word:${w}`, label: raw.trim(), type: "word" });
    }
    return list;
  };
  interface Side {
    mass: number;
    ids: { id: string; at: number }[];
  }
  const tally = (list: Thing[]) => {
    const m = new Map<string, Side & { label: string; type: "word" | "kind" }>();
    let total = 0;
    for (const t of list) {
      const w = t.weight ?? 1;
      total += w;
      for (const th of threads(t)) {
        const s = m.get(th.key) ?? { mass: 0, ids: [], label: th.label, type: th.type };
        s.mass += w;
        s.ids.push({ id: t.id, at: t.createdAt!.getTime() });
        m.set(th.key, s);
      }
    }
    return { m, total: total || 1 };
  };
  const r = tally(recent);
  const b = tally(before);
  const newest = (ids: { id: string; at: number }[]) => [...ids].sort((x, y) => y.at - x.at).map((x) => x.id);

  const rising: (Trend & { gain: number })[] = [];
  for (const [key, s] of r.m) {
    if (s.ids.length < 2) continue; // one thing is not a movement
    const share = s.mass / r.total;
    const was = (b.m.get(key)?.mass ?? 0) / b.total;
    // a thread on nearly everything lately says nothing unless it is new
    if (share > 0.8 && was > 0.5) continue;
    const gain = share - was;
    if (gain >= 0.08 && share >= was * 1.6) rising.push({ key, label: s.label, type: s.type, recent: share, before: was, fresh: was === 0, ids: newest(s.ids), gain });
  }
  rising.sort((x, y) => y.gain - x.gain || x.key.localeCompare(y.key));
  out.rising = rising.slice(0, max).map(({ gain: _gain, ...t }) => t);

  const fading: (Trend & { loss: number })[] = [];
  for (const [key, s] of b.m) {
    if (s.ids.length < 3) continue;
    const was = s.mass / b.total;
    const share = (r.m.get(key)?.mass ?? 0) / r.total;
    const loss = was - share;
    if (was >= 0.1 && share <= was * 0.35) fading.push({ key, label: s.label, type: s.type, recent: share, before: was, fresh: false, ids: newest(s.ids), loss });
  }
  fading.sort((x, y) => y.loss - x.loss || x.key.localeCompare(y.key));
  out.fading = fading.slice(0, max).map(({ loss: _loss, ...t }) => t);
  return out;
}
