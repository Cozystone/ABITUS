/**
 * Home shelves: rows of the person's own things, each gathered around something that runs through their world.
 * The engine chooses what the rows are (docs/ENGINE.md):
 *   - a maker, genre or place that several of their things point to, ranked by how strongly their present state
 *     resonates with it;
 *   - a word that several of their things carry, weighted by what they kept and said, discounted when it is on
 *     nearly everything;
 *   - what they have not looked at for a long time.
 * A row is its name and its things. Nothing here comes from outside the archive.
 */
import "server-only";
import { ENTITY_KINDS, type Entity } from "@/lib/db/schema";
import type { World } from "@/lib/engine";
import { resonate } from "@/lib/engine/resonance";
import { stateSeeds } from "@/lib/engine/today";

export interface Shelf {
  key: string;
  title: string;
  items: Entity[];
}

const SYMMETRIC = new Set(["same_era", "related_to", "placed_near", "grouped_with", "connected"]);
const DAY = 864e5;
export const KIND_WORDS = new Set<string>([...ENTITY_KINDS, ...ENTITY_KINDS.map((k) => `${k}s`), "movie", "movies", "song", "songs", "book", "books", "link", "links"]);

export function buildShelves(world: World, locale: "ko" | "en", now = new Date(), opts: { exclude?: Set<string>; max?: number } = {}): Shelf[] {
  const p = world.portrait;
  const things = world.things.filter((t) => !p.declined.has(t.id));
  if (things.length < 6) return [];
  const byId = new Map(things.map((t) => [t.id, t]));
  const newest = (ids: Iterable<string>) =>
    [...ids]
      .map((id) => byId.get(id)!)
      .sort((a, b) => +b.createdAt! - +a.createdAt!)
      .slice(0, 12)
      .map((t) => t.entity);

  let seeds = stateSeeds(things, world.signals, p, now);
  if (!seeds.size) seeds = new Map(things.map((t) => [t.id, 1]));
  const scores = resonate(world.graph(), seeds);

  // candidates: facts several things point to, and words several things carry
  const groups: { key: string; title: string; ids: Set<string>; score: number }[] = [];
  const factById = new Map(world.facts.map((f) => [f.id, f]));
  const around = new Map<string, Set<string>>();
  for (const r of world.relations) {
    if (r.layer !== "world" || r.status === "rejected" || SYMMETRIC.has(r.predicate)) continue;
    const [fact, thing] = factById.has(r.to) ? [r.to, r.from] : factById.has(r.from) ? [r.from, r.to] : [null, null];
    if (fact && thing && byId.has(thing)) (around.get(fact) ?? around.set(fact, new Set()).get(fact)!).add(thing);
  }
  for (const [id, ids] of around) if (ids.size >= 3) groups.push({ key: `fact:${id}`, title: factById.get(id)!.title, ids, score: (scores.get(id) ?? 0) * Math.sqrt(ids.size) });
  const carriers = new Map<string, Set<string>>();
  for (const t of things) for (const tag of new Set((t.tags ?? []).map((x) => x.toLowerCase().trim()).filter(Boolean))) (carriers.get(tag) ?? carriers.set(tag, new Set()).get(tag)!).add(t.id);
  const n = things.length;
  for (const [tag, ids] of carriers) {
    // a word that only repeats the kind ("film" on every film) is not a thread
    if (ids.size < 3 || ids.size > n * 0.6 || tag.length > 28 || KIND_WORDS.has(tag)) continue;
    groups.push({ key: `word:${tag}`, title: tag, ids, score: (scores.get(`word:${tag}`) ?? 0) * Math.sqrt(ids.size) });
  }
  groups.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));

  // take the strongest rows that are not mostly the same things as a row already taken
  const shelves: Shelf[] = [];
  const max = opts.max ?? 3;
  for (const g of groups) {
    if (shelves.length >= max) break;
    if (g.score <= 0) continue;
    const same = shelves.some((s) => s.items.filter((e) => g.ids.has(e.id)).length > Math.min(s.items.length, g.ids.size) * 0.6);
    if (!same) shelves.push({ key: g.key, title: g.title, items: newest(g.ids) });
  }

  // what has gone quiet
  const idle = (id: string, created?: Date) => now.getTime() - (p.lastSeen.get(id) ?? created ?? new Date(0)).getTime();
  const quiet = things
    .filter((t) => !opts.exclude?.has(t.id) && idle(t.id, t.createdAt) > 21 * DAY)
    .sort((a, b) => idle(b.id, b.createdAt) - idle(a.id, a.createdAt) || a.id.localeCompare(b.id))
    .slice(0, 12)
    .map((t) => t.entity);
  if (quiet.length >= 3) shelves.push({ key: "quiet", title: locale === "ko" ? "오랜만에" : "It's been a while", items: quiet });
  return shelves;
}
