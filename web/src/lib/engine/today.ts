/**
 * Today — the finite daily set, composed by the engine. Pure, unit-tested; the charter is docs/ENGINE.md.
 *
 * The set starts from the person's present state: what they kept and what they said in the last two weeks. Those
 * seeds resonate through their own graph; what settles is arranged by the mirror, with one bounded slot for a side
 * they have not looked at. Two more seeds are a different corner of their own archive each day, so the reflection
 * turns even when nothing new was kept. Nothing from outside the archive can appear.
 */
import { mirror, type Portrait, type Signal, type Thing, type UnseenReason } from "./mirror";
import { bridges, recall, resonate, type RGraph } from "./resonance";

const DAY = 864e5;

export function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The person's present state: things kept inside the window weigh 1, things they said something about inside the
 * window weigh 1.5 more. Flat inside the window: a thing kept yesterday is not worth more than one kept last week.
 */
export function stateSeeds(things: Thing[], signals: Signal[], p: Portrait, now: Date, opts: { windowDays?: number; saidBefore?: number } = {}): Map<string, number> {
  const windowDays = opts.windowDays ?? 14;
  const since = now.getTime() - windowDays * DAY;
  const known = new Set(things.map((t) => t.id));
  const seeds = new Map<string, number>();
  const add = (id: string, w: number) => {
    if (known.has(id) && !p.declined.has(id)) seeds.set(id, (seeds.get(id) ?? 0) + w);
  };
  // kept on the day the person kept it, weighed by what keeping it says; a save-for-later pile is not their state
  for (const t of things) if (t.createdAt && t.createdAt.getTime() >= since && (t.weight ?? 1) >= 0.2) add(t.id, t.weight ?? 1);
  const said = new Set<string>();
  for (const s of signals) {
    if (!s.at || s.at.getTime() < since || (opts.saidBefore !== undefined && s.at.getTime() >= opts.saidBefore)) continue;
    if ((s.kind === "liked" || s.kind === "impression" || s.kind === "experienced" || s.kind === "accepted") && !said.has(s.entityId)) {
      said.add(s.entityId);
      add(s.entityId, 1.5);
    }
  }
  return seeds;
}

export interface TodayPick<T extends Thing> {
  thing: T;
  role: "mirror" | "unseen";
  unseen?: UnseenReason;
  /** the seed that brought this to mind, when there is one */
  from?: string;
}

export interface TodayInput<T extends Thing> {
  things: T[];
  graph: RGraph;
  portrait: Portrait;
  signals: Signal[];
  now: Date;
  /** keeps one person's day apart from another's; never anything about other people */
  salt: string;
  slots?: number;
  /** ceiling for the unseen side; 0.25 of four slots is one */
  unseenShare?: number;
}

export function composeToday<T extends Thing>(input: TodayInput<T>): TodayPick<T>[] {
  const { things, graph, portrait: p, signals, now, salt } = input;
  const slots = input.slots ?? 4;
  if (things.length < 3) return [];
  const day = dayKey(now);
  const dayStart = new Date(`${day}T00:00:00Z`).getTime();
  // what was looked at through the engine before today rests for a month; what was touched today stays, so the set
  // does not reshuffle under the person's hands
  const resting = (id: string) => {
    const at = p.lastSeen.get(id)?.getTime();
    return at !== undefined && at < dayStart && at > now.getTime() - 30 * DAY;
  };
  // what the person says today moves tomorrow's set, not the one in front of them
  const state = stateSeeds(things, signals, p, now, { saidBefore: dayStart });
  const open = things.filter((t) => !p.declined.has(t.id) && !resting(t.id) && !state.has(t.id));
  // a different corner of the person's own archive each day
  const byDay = [...open].sort((a, b) => hash(`${salt}|${day}|${a.id}`) - hash(`${salt}|${day}|${b.id}`) || a.id.localeCompare(b.id));
  const angles = byDay.slice(0, Math.min(2, Math.max(0, open.length - slots)));
  const seeds = new Map(state);
  for (const a of angles) seeds.set(a.id, 0.5);
  const eligible = open.filter((t) => !seeds.has(t.id));
  const byId = new Map(eligible.map((t) => [t.id, t]));

  const rank = new Map<string, number>();
  for (const r of recall(graph, seeds, 60)) if (byId.has(r.id) && r.score > 0) rank.set(r.id, r.score);
  const pool = new Map<string, T>();
  const take = (list: T[], n: number) => {
    for (const t of list.slice(0, n)) pool.set(t.id, t);
  };
  take([...rank.keys()].map((id) => byId.get(id)!), 16);
  const br = bridges(graph);
  take(eligible.filter((t) => br.has(t.id)), 4);
  const idle = (t: T) => now.getTime() - (p.lastSeen.get(t.id) ?? t.createdAt ?? new Date(0)).getTime();
  const quiet = [...eligible].sort((a, b) => idle(b) - idle(a) || a.id.localeCompare(b.id));
  take(quiet.filter((t) => idle(t) > 21 * DAY), 6);
  const minShare = Math.min(...[...p.kinds.values()].filter((v) => v > 0), 1);
  take(quiet.filter((t) => (p.kinds.get(t.kind) ?? 0) <= Math.max(minShare, 0.12)), 4);
  // a thin graph brings little to mind; the rest of the day's corner fills in
  if (pool.size < slots * 2) take(byDay.filter((t) => byId.has(t.id) && !pool.has(t.id)), slots * 3 - pool.size);

  const shown = mirror([...pool.values()], p, { slots, unseenShare: input.unseenShare ?? 0.25, now, bridges: br, rank });
  return shown.map((s) => {
    let from: string | undefined;
    if (s.role === "mirror" && rank.has(s.thing.id)) {
      const back = resonate(graph, new Map([[s.thing.id, 1]]));
      let best = 0;
      for (const id of seeds.keys()) {
        const v = (back.get(id) ?? 0) * (state.has(id) ? 1 : 0.5);
        if (v > best) [best, from] = [v, id];
      }
    }
    return { thing: s.thing, role: s.role, unseen: s.unseen, from };
  });
}
