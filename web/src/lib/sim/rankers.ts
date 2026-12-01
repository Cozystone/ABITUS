/** The ranking rules compared on synthetic people. Each takes what the app would give it, never the hidden truth. */
import { savedAffinity } from "../saved-affinity";
import { freshOpening, paletteCategory, tasteOpening, type Tile } from "../palette";
import type { EntityCandidate } from "../providers/types";
import { mediumAffinity } from "../engine/medium-affinity";
import { isBulk, keepWeight } from "../engine/provenance";
import { rankForTaste, type RankParams, type Voter } from "../engine/taste-rank";
import { rng, type Person, type Work } from "./world";

const seen = (w: Work) => ({ id: w.id, title: w.title, kind: w.kind, tags: w.tags, attributes: w.attributes });

export function votersOf(p: Person): Voter[] {
  return p.archive.map((w) => ({ ...seen(w), weight: keepWeight({ createdAt: w.keptAt, attributes: w.attributes }), keptAt: w.keptAt, boards: w.boards }));
}

function shuffled(p: Person, seed: number): Work[] {
  const r = rng(seed);
  return p.pool.map((w) => ({ w, k: r() })).sort((a, b) => a.k - b.k).map((x) => x.w);
}

export function random(p: Person, seed: number): Work[] {
  return shuffled(p, seed);
}

/**
 * The home page as it stands (Astra, 9dffe2c): only hand picks and non-imported things count, newest first, at most
 * 48; a random walk over boards and subjects scores candidates; freshOpening mixes that score with noise of the same
 * size. `noise: false` is its walk without the noise, to separate the walk from the shuffle.
 */
export function homeNow(p: Person, seed: number, noise = true): Work[] {
  const picks = p.archive
    .filter((w) => w.attributes.picked === true || !("importJobId" in w.attributes))
    .sort((a, b) => +b.keptAt - +a.keptAt)
    .slice(0, 48);
  const members = p.archive.flatMap((w) => w.boards.map((board) => ({ id: w.id, title: w.title, tags: w.tags, attributes: w.attributes, board }))).slice(0, 512);
  const pool = p.pool.map(seen);
  const score = savedAffinity(picks.map(seen), pool, members, seed);
  const r = rng(seed ^ 0x5bd1);
  return p.pool
    .map((w, i) => ({ w, rank: (noise ? (i / p.pool.length) * 0.4 + r() : r() * 1e-6) - score(pool[i]) }))
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.w);
}

/** The same walk, given everything the person kept (imports included), without noise. */
export function walkAll(p: Person, seed: number): Work[] {
  const picks = [...p.archive].sort((a, b) => +b.keptAt - +a.keptAt).slice(0, 48);
  const members = p.archive.flatMap((w) => w.boards.map((board) => ({ id: w.id, title: w.title, tags: w.tags, attributes: w.attributes, board }))).slice(0, 512);
  const pool = p.pool.map(seen);
  const score = savedAffinity(picks.map(seen), pool, members, seed);
  const order = shuffled(p, seed);
  const by = new Map(p.pool.map((w, i) => [w.id, score(pool[i])]));
  return order.sort((a, b) => by.get(b.id)! - by.get(a.id)!);
}

/** Plain word overlap with the whole archive: the simplest honest baseline. */
export function overlap(p: Person, seed: number): Work[] {
  const evidence = p.archive.map((w) => ({ kind: w.kind, tags: w.tags, facets: Object.values(w.attributes).filter((v): v is string => typeof v === "string"), weight: keepWeight({ createdAt: w.keptAt, attributes: w.attributes }) }));
  const bag = new Map<string, number>();
  for (const e of evidence) for (const f of [...e.tags, ...e.facets]) bag.set(f.toLowerCase(), (bag.get(f.toLowerCase()) ?? 0) + e.weight);
  const score = (w: Work) => {
    const facts = [...w.tags, ...Object.values(w.attributes).filter((v): v is string => typeof v === "string")];
    return facts.reduce((a, f) => a + Math.log1p(bag.get(f.toLowerCase()) ?? 0), 0) / Math.sqrt(Math.max(1, facts.length)) + 0.1 * mediumAffinity(w.kind, facts, evidence);
  };
  const by = new Map(p.pool.map((w) => [w.id, score(w)]));
  return shuffled(p, seed).sort((a, b) => by.get(b.id)! - by.get(a.id)!);
}

export function tasteRank(p: Person, seed: number, params?: Partial<RankParams>, voters: Voter[] = votersOf(p)): Work[] {
  return rankForTaste(voters, p.pool, { declined: p.dismissed.map(seen), now: new Date(Date.UTC(2026, 11, 1)), seed, places: 24, params });
}

const tile = (w: Work): Tile => ({ id: w.id, candidate: { kind: w.kind, title: w.title, tags: w.tags, attributes: w.attributes, externalIds: {}, provider: "sim", coverUrl: "x", confidence: 1 } as unknown as EntityCandidate });
const back = (p: Person, tiles: Tile[]) => {
  const by = new Map(p.pool.map((w) => [w.id, w]));
  return tiles.map((t) => by.get(t.id)!);
};

/** The home wall as the app built it at 9dffe2c: saved affinity over picks, then freshOpening (noise, media round-robin). */
export function wallBefore(p: Person, seed: number): Work[] {
  const picks = p.archive.filter((w) => w.attributes.picked === true || !("importJobId" in w.attributes)).sort((a, b) => +b.keptAt - +a.keptAt).slice(0, 48);
  const members = p.archive.flatMap((w) => w.boards.map((board) => ({ id: w.id, title: w.title, tags: w.tags, attributes: w.attributes, board }))).slice(0, 512);
  const tiles = p.pool.map(tile);
  const score = savedAffinity(picks.map(seen), tiles.map((t) => t.candidate), members, seed);
  return back(p, freshOpening(tiles, new Set(), seed, score));
}

/** The home wall as built now: taste rank over everything kept, with a bounded unseen side, then tasteOpening. */
export function wallAfter(p: Person, seed: number, unseen = 0.15): Work[] {
  const tiles = p.pool.map(tile);
  const ranked = rankForTaste(votersOf(p), tiles.map((t) => ({ ...t.candidate, id: t.id })), { declined: p.dismissed.map(seen), now: new Date(Date.UTC(2026, 11, 1)), seed, places: 48, unseen });
  const by = new Map(tiles.map((t) => [t.id, t]));
  const kept = p.archive.map((w) => paletteCategory(tile(w).candidate));
  return back(p, tasteOpening(ranked.map((c) => by.get(c.id!)!), new Set(), seed, kept));
}

/** The best any ranking could do with the hidden truth in hand: the ceiling, not a competitor. */
export function oracle(p: Person): Work[] {
  return [...p.pool].sort((a, b) => p.relevance.get(b.id)! - p.relevance.get(a.id)!);
}

export const importsDropped = (p: Person) => p.archive.filter((w) => "importJobId" in w.attributes && isBulk({ createdAt: w.keptAt, attributes: w.attributes })).length;
