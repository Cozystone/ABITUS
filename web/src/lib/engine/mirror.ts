/**
 * The ABITUS engine — a mirror, not a feed. Pure functions, unit-tested; the charter is docs/ENGINE.md.
 *
 * What the engine may use (and nothing else):
 *   1. what the person kept (their archive),
 *   2. what the person said (likes, dislikes, impressions, accepted / rejected connections, lived notes),
 *   3. verifiable facts about those things.
 * What it never uses: time on screen, scroll depth, click-through, popularity, other people's behaviour, recency of
 * engagement, anything optimised to bring the person back. There is no parameter through which such a signal could
 * enter: `Signal` below is the complete input vocabulary.
 *
 * What it returns:
 *   - a projection: results distributed like the person's own world (their mix of kinds), each with a reason drawn
 *     from their own data;
 *   - an unseen side: a bounded, labelled share of things they have but have not looked at lately, sides of their
 *     archive that are thin, and bridges between parts of it that never met. It shows; it does not push — the share
 *     is a ceiling, set by the person, and can be zero.
 */

export type SignalKind = "saved" | "liked" | "disliked" | "experienced" | "impression" | "accepted" | "rejected" | "seen";
export interface Signal {
  entityId: string;
  kind: SignalKind;
  /** when the person did it; used only to tell "not looked at lately", never to reward frequency */
  at?: Date;
}

export interface Thing {
  id: string;
  kind: string;
  title: string;
  year?: number | null;
  tags?: string[];
  /** makers, genres, places, movements this thing is linked to by facts */
  facets?: string[];
  /** when the person kept it (the provider's "added" date for imported things), not when the row was written */
  createdAt?: Date;
  /** how much this one thing says about the person, 0..1 (lib/engine/provenance.ts); 1 when absent */
  weight?: number;
  /** arrived in bulk from a connected account or an export file: counts with diminishing returns */
  bulk?: boolean;
}

export interface Portrait {
  total: number;
  /** share of each kind in what the person kept, sums to 1 */
  kinds: Map<string, number>;
  /** weight of each tag / facet from what was kept and said; a dislike or a rejected connection lowers it */
  facets: Map<string, number>;
  decades: Map<number, number>;
  /** things the person explicitly turned away from */
  declined: Set<string>;
  /** last time the person looked at a thing through the engine */
  lastSeen: Map<string, Date>;
}

import { tempered } from "./provenance";

const norm = (s: string) => s.toLowerCase().trim();

/** Build the portrait from the archive and the person's own statements. Statements weigh more than keeping. */
export function portrait(things: Thing[], signals: Signal[]): Portrait {
  const byId = new Map(things.map((t) => [t.id, t]));
  const kinds = new Map<string, number>();
  const facets = new Map<string, number>();
  const decades = new Map<number, number>();
  const declined = new Set<string>();
  const lastSeen = new Map<string, Date>();
  const add = (t: Thing, w: number) => {
    for (const f of [...(t.tags ?? []), ...(t.facets ?? [])]) facets.set(norm(f), (facets.get(norm(f)) ?? 0) + w);
    if (t.year) decades.set(Math.floor(t.year / 10) * 10, (decades.get(Math.floor(t.year / 10) * 10) ?? 0) + Math.max(0, w));
  };
  // what was handed over one at a time counts in full; what arrived in bulk counts by what it says (a like more than
  // a save-for-later) and with diminishing returns, so one connected account cannot become the whole portrait
  const bulk = new Map<string, number>();
  for (const t of things) {
    const w = t.weight ?? 1;
    if (t.bulk) bulk.set(t.kind, (bulk.get(t.kind) ?? 0) + w);
    else kinds.set(t.kind, (kinds.get(t.kind) ?? 0) + w);
    add(t, w);
  }
  for (const [k, m] of bulk) kinds.set(k, (kinds.get(k) ?? 0) + tempered(m));
  for (const s of signals) {
    const t = byId.get(s.entityId);
    if (!t) continue;
    if (s.kind === "liked" || s.kind === "impression" || s.kind === "experienced" || s.kind === "accepted") add(t, 1.5);
    if (s.kind === "disliked" || s.kind === "rejected") {
      add(t, -1.5);
      if (s.kind === "disliked") declined.add(t.id);
    }
    if (s.at && (s.kind === "seen" || s.kind === "liked" || s.kind === "experienced")) {
      const prev = lastSeen.get(t.id);
      if (!prev || prev < s.at) lastSeen.set(t.id, s.at);
    }
  }
  const mass = [...kinds.values()].reduce((a, n) => a + n, 0);
  for (const [k, n] of kinds) kinds.set(k, mass ? n / mass : 0);
  return { total: things.length, kinds, facets, decades, declined, lastSeen };
}

/** How much a thing belongs to the portrait: overlap of its tags / facets with what the person kept and said. In [0,1]. */
export function affinity(t: Thing, p: Portrait): { score: number; because: string[] } {
  const fs = [...new Set([...(t.tags ?? []), ...(t.facets ?? [])].map(norm))];
  if (!fs.length) return { score: 0, because: [] };
  const max = Math.max(1, ...p.facets.values());
  const hits = fs.map((f) => ({ f, w: p.facets.get(f) ?? 0 })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w);
  const score = Math.min(1, hits.reduce((a, x) => a + x.w / max, 0) / Math.min(3, fs.length));
  return { score, because: hits.slice(0, 2).map((x) => x.f) };
}

export type UnseenReason = "dormant" | "thin-side" | "bridge";
export interface Shown<T extends Thing> {
  thing: T;
  /** "mirror": it belongs to the portrait; "unseen": a side the person has not looked at */
  role: "mirror" | "unseen";
  unseen?: UnseenReason;
  because: string[];
}

export interface MirrorOptions {
  slots: number;
  /** ceiling for the unseen side, 0..0.4 (default 0.2). The engine may show less, never more. */
  unseenShare?: number;
  now?: Date;
  /** ids that connect two otherwise unconnected parts of the archive (computed by the caller from the graph) */
  bridges?: Set<string>;
  /**
   * How strongly each candidate was brought to mind (resonance). When given, mirror slots inside each kind are filled
   * in this order instead of by word overlap; the division among kinds stays the person's own.
   */
  rank?: Map<string, number>;
}

/** Largest-remainder allocation of `slots` across kinds in proportion to `shares`. */
export function allocate(shares: Map<string, number>, slots: number): Map<string, number> {
  const out = new Map<string, number>();
  const entries = [...shares.entries()].filter(([, s]) => s > 0);
  const sum = entries.reduce((a, [, s]) => a + s, 0) || 1;
  let used = 0;
  const rema: [string, number][] = [];
  for (const [k, s] of entries) {
    const exact = (s / sum) * slots;
    const whole = Math.floor(exact);
    out.set(k, whole);
    used += whole;
    rema.push([k, exact - whole]);
  }
  rema.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (let i = 0; used < slots && i < rema.length; i++, used++) out.set(rema[i][0], (out.get(rema[i][0]) ?? 0) + 1);
  return out;
}

/**
 * Choose what to show from `candidates`.
 * Mirror slots are divided among kinds the way the person's own archive is divided, and filled by affinity.
 * Unseen slots (at most `unseenShare` of the total) go, in this order, to: bridges, things from the person's thinnest
 * sides, and things not looked at for the longest time. Declined things are never shown.
 */
export function mirror<T extends Thing>(candidates: T[], p: Portrait, opts: MirrorOptions): Shown<T>[] {
  const share = Math.max(0, Math.min(0.4, opts.unseenShare ?? 0.2));
  const now = opts.now ?? new Date();
  const pool = candidates.filter((c) => !p.declined.has(c.id));
  const slots = Math.min(opts.slots, pool.length);
  const unseenSlots = Math.min(Math.floor(slots * share), pool.length);
  const mirrorSlots = slots - unseenSlots;

  // --- mirror: proportional to the person's own mix ---
  const present = new Map<string, number>();
  for (const c of pool) if (!present.has(c.kind)) present.set(c.kind, p.kinds.get(c.kind) ?? 0);
  // kinds the person has never kept get no mirror slots; they can only appear on the unseen side
  const alloc = allocate(present, mirrorSlots);
  const rk = (c: T) => opts.rank?.get(c.id) ?? 0;
  const scored = pool.map((c) => ({ c, a: affinity(c, p) })).sort((x, y) => rk(y.c) - rk(x.c) || y.a.score - x.a.score || x.c.title.localeCompare(y.c.title));
  const taken = new Set<string>();
  const out: Shown<T>[] = [];
  for (const [kind, n] of alloc) {
    for (const s of scored.filter((x) => x.c.kind === kind).slice(0, n)) {
      taken.add(s.c.id);
      out.push({ thing: s.c, role: "mirror", because: s.a.because });
    }
  }
  // kinds with too few candidates leave slots; give them to the best remaining, still by affinity
  for (const s of scored) {
    if (out.length >= mirrorSlots) break;
    if (taken.has(s.c.id) || (p.kinds.get(s.c.kind) ?? 0) === 0) continue;
    taken.add(s.c.id);
    out.push({ thing: s.c, role: "mirror", because: s.a.because });
  }

  // --- unseen: bounded and labelled ---
  const rest = pool.filter((c) => !taken.has(c.id));
  const minShare = Math.min(...[...p.kinds.values()].filter((v) => v > 0), 1);
  const thin = (c: T) => (p.kinds.get(c.kind) ?? 0) <= Math.max(minShare, 0.12);
  const idle = (c: T) => now.getTime() - (p.lastSeen.get(c.id) ?? c.createdAt ?? new Date(0)).getTime();
  const unseen: Shown<T>[] = [];
  const push = (c: T, why: UnseenReason) => {
    if (unseen.length >= unseenSlots || taken.has(c.id)) return;
    taken.add(c.id);
    unseen.push({ thing: c, role: "unseen", unseen: why, because: [] });
  };
  for (const c of rest) if (opts.bridges?.has(c.id)) push(c, "bridge");
  for (const c of rest.filter(thin).sort((a, b) => idle(b) - idle(a))) push(c, "thin-side");
  for (const c of rest.sort((a, b) => idle(b) - idle(a))) if (idle(c) > 21 * 864e5) push(c, "dormant");

  // if the unseen side could not fill its ceiling, the mirror takes the remaining slots (never the other way round)
  for (const s of scored) {
    if (out.length + unseen.length >= slots) break;
    if (taken.has(s.c.id)) continue;
    taken.add(s.c.id);
    out.push({ thing: s.c, role: "mirror", because: s.a.because });
  }
  // place unseen items at regular intervals so they read as asides, not as a block
  const merged: Shown<T>[] = [...out];
  const step = unseen.length ? Math.max(2, Math.floor(merged.length / unseen.length)) : 0;
  unseen.forEach((u, i) => merged.splice(Math.min(merged.length, (i + 1) * step + i), 0, u));
  return merged;
}

/**
 * Drift: how far what was shown (mirror role only) departs from the person's own mix of kinds.
 * Total-variation distance in [0,1]; 0 means the shown set is distributed exactly like the archive.
 */
export function drift<T extends Thing>(shown: Shown<T>[], p: Portrait): number {
  const m = shown.filter((s) => s.role === "mirror");
  if (!m.length) return 0;
  const got = new Map<string, number>();
  for (const s of m) got.set(s.thing.kind, (got.get(s.thing.kind) ?? 0) + 1 / m.length);
  const kinds = new Set([...got.keys(), ...p.kinds.keys()]);
  let d = 0;
  for (const k of kinds) d += Math.abs((got.get(k) ?? 0) - (p.kinds.get(k) ?? 0));
  return d / 2;
}
