/**
 * Discover: things from outside the archive, reached by following the person's own world outward (docs/ENGINE.md).
 *
 * The engine decides where to look, never an editorial list:
 *  - the facts (makers, genres, movements) that the person's present state resonates with most are followed to
 *    other works attached to them;
 *  - the word that ties two different kinds of their things together is followed into a kind they keep little of;
 *  - for the unseen side, the same is done starting from their thinnest sides and from what they have not looked at
 *    for a long time.
 * What comes back is arranged by the mirror: divided among kinds the way the archive is, the unseen side under its
 * ceiling, nothing the person already turned away from. Candidates come from providers and are never invented.
 */
import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { searchMusic, searchWikidata, relatedByProperty, releaseGroupsByArtist } from "@/lib/providers";
import type { EntityCandidate } from "@/lib/providers";
import type { DiscoverMode, Entity } from "@/lib/db/schema";
import { loadWorld, type EThing } from "@/lib/engine";
import { mirror, type Thing } from "@/lib/engine/mirror";
import { buildGraph, resonate } from "@/lib/engine/resonance";
import { stateSeeds } from "@/lib/engine/today";
import { searchYouTube, youtubeConnected } from "@/lib/providers/youtube-search";
import { openPictures, openWriting } from "@/lib/providers/open";
import { mediumAffinity } from "@/lib/engine/medium-affinity";
import { KIND_WORDS } from "./home";

export interface DiscoverItem {
  id: string;
  mode: DiscoverMode;
  role: "mirror" | "unseen";
  candidate: EntityCandidate;
  reason: string;
  evidence: { entityIds: string[]; detail: string };
  provider: string;
}

const KINDS: Entity["kind"][] = ["film", "music", "album", "artist", "place", "object", "artwork", "person", "brand", "food"];
const SYMMETRIC = new Set(["same_era", "related_to", "placed_near", "grouped_with", "connected"]);
const DAY = 864e5;
/** The share a kind not kept yet is given in Discover when it is reached along the person's own thread. */
const STANDING_SHARE = 0.18;

interface Hub {
  fact: Entity;
  subjects: Set<string>;
  predicates: Set<string>;
}
interface Route {
  mode: DiscoverMode;
  unseen: boolean;
  weight: number;
  reason: string;
  evidence: DiscoverItem["evidence"];
  fetch: () => Promise<EntityCandidate[]>;
}

/**
 * A word alone is ambiguous ("jazz" is also a basketball team, "modal" also a logic). The kind of the things that
 * carry it says which sense the person means, so the question asked outside carries that sense with it.
 */
function inContext(word: string, carriers: { kind: string }[]): string {
  const n = (ks: string[]) => carriers.filter((c) => ks.includes(c.kind)).length;
  const music = n(["music", "album", "artist"]);
  const film = n(["film"]);
  const sense = music > carriers.length / 2 ? "music" : film > carriers.length / 2 ? "film" : "";
  return sense && !word.toLowerCase().includes(sense) ? `${word} ${sense}` : word;
}

async function fromHub(h: Hub): Promise<EntityCandidate[]> {
  const ids = h.fact.externalIds;
  let cands: EntityCandidate[] = [];
  if (ids.musicbrainz && h.fact.kind === "artist") cands = await releaseGroupsByArtist(ids.musicbrainz, 6);
  else if (ids.wikidata) {
    for (const p of h.predicates) {
      cands.push(...(await relatedByProperty(ids.wikidata, p, 6)));
      if (cands.length >= 6) break;
    }
  }
  if (!cands.length) cands = (await searchWikidata(h.fact.title, 5)).filter((c) => c.title.toLowerCase() !== h.fact.title.toLowerCase());
  // attach the hub's real title to the world fact so saving the suggestion links it back into the graph
  for (const c of cands) for (const f of c.worldFacts ?? []) if (!f.objectTitle) f.objectTitle = h.fact.title;
  return cands;
}

export async function discover(workspaceId: string, opts: { unseenShare?: number; limit?: number; now?: Date } = {}): Promise<{ items: DiscoverItem[]; note?: "empty" | "thin" | "providers" }> {
  const db = await getDb();
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 12;
  const share = Math.max(0, Math.min(0.4, opts.unseenShare ?? 0.2));
  const world = await loadWorld(workspaceId);
  const p = world.portrait;
  // things marked "not for AI" are not followed outward
  const things = world.things.filter((t) => t.entity.privacy !== "excluded_from_ai" && !p.declined.has(t.id));
  if (!things.length) return { items: [], note: "empty" };
  const byId = new Map(things.map((t) => [t.id, t]));
  const g = buildGraph([...things.map((t) => ({ id: t.id, tags: [...(t.tags ?? []), ...(t.facets ?? [])] })), ...world.facts.map((f) => ({ id: f.id, isFact: true }))], world.relations);

  // hubs: fact nodes the person's things point to
  const factById = new Map(world.facts.map((f) => [f.id, f]));
  const hubs = new Map<string, Hub>();
  for (const r of world.relations) {
    if (r.layer !== "world" || r.status === "rejected" || SYMMETRIC.has(r.predicate)) continue;
    const fact = factById.get(r.to);
    if (!fact || !byId.has(r.from) || !(fact.externalIds.wikidata || fact.externalIds.musicbrainz)) continue;
    const h = hubs.get(fact.id) ?? { fact, subjects: new Set<string>(), predicates: new Set<string>() };
    h.subjects.add(r.from);
    h.predicates.add(r.predicate);
    hubs.set(fact.id, h);
  }
  // words: who carries each tag
  const carriers = new Map<string, EThing[]>();
  for (const t of things) for (const tag of new Set((t.tags ?? []).map((x) => x.toLowerCase().trim()).filter(Boolean))) (carriers.get(tag) ?? carriers.set(tag, []).get(tag)!).push(t);

  const titles = (ids: Iterable<string>) => [...ids].map((id) => byId.get(id)?.title).filter(Boolean).join(", ");
  const hubRoute = (h: Hub, unseen: boolean, weight: number): Route => ({
    mode: unseen ? "serendipity" : "adjacent",
    unseen,
    weight,
    reason: `${titles(h.subjects)} → ${h.fact.title} (${[...h.predicates].map((x) => x.replace(/_/g, " ")).join("/")})`,
    evidence: { entityIds: [...h.subjects, h.fact.id], detail: `${h.subjects.size} kept → ${h.fact.title}` },
    fetch: () => fromHub(h),
  });
  const topHubs = (scores: Map<string, number>, n: number, skip: Set<string>) =>
    [...hubs.values()]
      .filter((h) => !skip.has(h.fact.id) && (scores.get(h.fact.id) ?? 0) > 0)
      .sort((a, b) => scores.get(b.fact.id)! - scores.get(a.fact.id)! || a.fact.id.localeCompare(b.fact.id))
      .slice(0, n);
  // kinds from the thinnest up: first the ones the person keeps, then any
  const thinFirst = [...KINDS].sort((a, b) => (p.kinds.get(a) ?? 0) - (p.kinds.get(b) ?? 0));
  const keptThinFirst = thinFirst.filter((k) => (p.kinds.get(k) ?? 0) > 0);

  const routes: Route[] = [];
  const used = new Set<string>();

  // --- the mirror side: start from the person's present state, or from all of it when nothing is recent ---
  let seeds = stateSeeds(things, world.signals, p, now);
  if (!seeds.size) seeds = stateSeeds(things, world.signals, p, now, { windowDays: 36500 });
  const scores = resonate(g, seeds);
  topHubs(scores, 3, used).forEach((h, i) => {
    used.add(h.fact.id);
    routes.push(hubRoute(h, false, 1 - i * 0.2));
  });
  const word = [...carriers.entries()]
    .filter(([tag, ts]) => new Set(ts.map((t) => t.kind)).size >= 2 && (scores.get(`word:${tag}`) ?? 0) > 0)
    .sort((a, b) => scores.get(`word:${b[0]}`)! - scores.get(`word:${a[0]}`)! || a[0].localeCompare(b[0]))[0];
  if (word) {
    const [tag, ts] = word;
    const has = new Set(ts.map((t) => t.kind));
    const kind = keptThinFirst.find((k) => !has.has(k)) ?? thinFirst.find((k) => !has.has(k)) ?? "artwork";
    routes.push({
      mode: "cross_domain",
      unseen: false,
      weight: 0.7,
      reason: `"${tag}" ties ${[...has].join(" and ")} together → ${kind}`,
      evidence: { entityIds: ts.map((t) => t.id), detail: `shared word: ${tag}` },
      fetch: async () => (await searchWikidata(`${tag} ${kind}`, 6)).filter((c) => !has.has(c.kind)),
    });
  }

  // --- YouTube, when the person connected it: the channel and the word their state resonates with most ---
  if (await youtubeConnected(workspaceId)) {
    const channels = new Map<string, { name: string; id: string; things: EThing[] }>();
    for (const t of things) {
      const a = t.entity.attributes as { channel?: unknown; channelId?: unknown };
      if (typeof a.channel !== "string" || typeof a.channelId !== "string") continue;
      const c = channels.get(a.channelId) ?? { name: a.channel, id: a.channelId, things: [] };
      c.things.push(t);
      channels.set(a.channelId, c);
    }
    const strength = (ts: EThing[]) => ts.reduce((n, t) => n + (scores.get(t.id) ?? 0) + (t.weight ?? 1) * 1e-4, 0);
    const channel = [...channels.values()].filter((c) => c.things.length >= 2).sort((a, b) => strength(b.things) - strength(a.things) || a.id.localeCompare(b.id))[0];
    if (channel)
      routes.push({
        mode: "adjacent",
        unseen: false,
        weight: 0.9,
        reason: `${titles(channel.things.slice(0, 4).map((t) => t.id))} → ${channel.name}`,
        evidence: { entityIds: channel.things.map((t) => t.id), detail: `${channel.things.length} kept from ${channel.name}` },
        fetch: () => searchYouTube(workspaceId, { channelId: channel.id }, 8),
      });
    const thread = [...carriers.entries()]
      .filter(([tag, ts]) => ts.length >= 2 && ts.length <= things.length * 0.6 && !KIND_WORDS.has(tag) && tag.length >= 2)
      .sort((a, b) => (scores.get(`word:${b[0]}`) ?? 0) - (scores.get(`word:${a[0]}`) ?? 0) || b[1].length - a[1].length || a[0].localeCompare(b[0]))[0];
    if (thread)
      routes.push({
        mode: "adjacent",
        unseen: false,
        weight: 0.75,
        reason: `"${thread[0]}" runs through ${thread[1].length} kept things`,
        evidence: { entityIds: thread[1].map((t) => t.id), detail: `word: ${thread[0]}` },
        fetch: () => searchYouTube(workspaceId, { q: inContext(thread[0], thread[1]) }, 8),
      });
  }

  // --- open sources, no account needed: pictures and writing for the words that run through what the person keeps ---
  const threads = [...carriers.entries()]
    .filter(([tag, ts]) => ts.length >= 2 && ts.length <= Math.max(2, things.length * 0.6) && !KIND_WORDS.has(tag) && tag.length >= 2 && tag.length <= 40)
    .sort((a, b) => (scores.get(`word:${b[0]}`) ?? 0) - (scores.get(`word:${a[0]}`) ?? 0) || b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, 2);
  if (!threads.length) {
    const seed = [...things].sort((a,b)=>(scores.get(b.id)??0)-(scores.get(a.id)??0))[0];
    if (seed) threads.push([seed.tags?.find(t=>!KIND_WORDS.has(t) && !t.startsWith("#")) || seed.title, [seed]]);
  }
  threads.forEach(([tag, ts], i) => {
    const evidence = { entityIds: ts.slice(0, 12).map((t) => t.id), detail: `word: ${tag}` };
    routes.push({ mode: "cross_domain", unseen: false, weight: 0.85 - i * 0.1, reason: `"${tag}" runs through ${ts.length} kept things → pictures`, evidence, fetch: () => openPictures(inContext(tag, ts), 3) });
    if (i === 0 && ts.some((thing) => thing.kind === "music" || thing.kind === "album")) {
      routes.push({ mode: "cross_domain", unseen: false, weight: 0.85, reason: `Music linked to ${tag}`, evidence,
        fetch: async () => (await searchMusic(tag, 3)).filter((candidate) => candidate.kind === "album" || candidate.kind === "music") });
    }
    routes.push({ mode: "cross_domain", unseen: false, weight: 0.8 - i * 0.1, reason: `"${tag}" runs through ${ts.length} kept things → writing`, evidence, fetch: () => openWriting(inContext(tag, ts), 2) });
  });

  // --- the unseen side: start from the thinnest sides and from what was not looked at for a long time ---
  if (share > 0) {
    const minShare = Math.min(...[...p.kinds.values()].filter((v) => v > 0), 1);
    const thin = p.kinds.size > 1 ? things.filter((t) => (p.kinds.get(t.kind) ?? 0) <= Math.max(minShare, 0.12)) : [];
    const idle = (t: EThing) => now.getTime() - (p.lastSeen.get(t.id) ?? t.createdAt ?? new Date(0)).getTime();
    const quiet = things.filter((t) => idle(t) > 21 * DAY).sort((a, b) => idle(b) - idle(a) || a.id.localeCompare(b.id)).slice(0, 6);
    const far = new Map([...thin, ...quiet].map((t) => [t.id, 1]));
    if (far.size) {
      const [h] = topHubs(resonate(g, far), 1, used);
      if (h) routes.push(hubRoute(h, true, 0.1));
      else {
        const rare = [...far.keys()]
          .flatMap((id) => (byId.get(id)!.tags ?? []).map((x) => ({ tag: x.toLowerCase().trim(), t: byId.get(id)! })))
          .filter((x) => x.tag)
          .sort((a, b) => (carriers.get(a.tag)?.length ?? 0) - (carriers.get(b.tag)?.length ?? 0) || a.tag.localeCompare(b.tag))[0];
        if (rare)
          routes.push({
            mode: "serendipity",
            unseen: true,
            weight: 0.1,
            reason: `${rare.t.title} → "${rare.tag}"`,
            evidence: { entityIds: [rare.t.id], detail: `rare word: ${rare.tag}` },
            fetch: () => searchWikidata(`${rare.tag} ${rare.t.kind}`, 5),
          });
      }
    }
  }
  if (!routes.length) return { items: [], note: "thin" };

  // --- ask the providers, then let the mirror arrange what came back ---
  const answers = await Promise.allSettled(routes.map((r) => r.fetch()));
  const failed = answers.some((a) => a.status === "rejected");
  const past = await db.select().from(schema.recommendations).where(eq(schema.recommendations.workspaceId, workspaceId)).orderBy(desc(schema.recommendations.createdAt));
  const key = (title: string) => title.toLowerCase().trim();
  const closed = new Set(past.filter((r) => r.status !== "new").map((r) => key(String((r.candidate as { title?: string }).title ?? ""))));
  const identity = (candidate: EntityCandidate) => JSON.stringify([candidate.provider, candidate.kind, candidate.providerUrl || Object.entries(candidate.externalIds || {}).sort(), key(candidate.title)]);
  const dismissedChannels=new Map<string,number>();
  for(const row of past) {
    const c=row.candidate as unknown as EntityCandidate;
    const channel=c.attributes?.channelId;
    if(row.status==="dismissed" && typeof channel==="string") dismissedChannels.set(channel,1+(dismissedChannels.get(channel)??0));
  }
  const waiting = new Map(past.filter((r) => r.status === "new").map((r) => [identity(r.candidate as unknown as EntityCandidate), r.id]));
  const have = new Set(world.things.map((t) => key(t.title)));
  const haveVideo = new Set(world.things.map((t) => t.entity.externalIds.youtube).filter(Boolean));
  const seen = new Set<string>();
  const cands: (Thing & { candidate: EntityCandidate; route: Route })[] = [];
  const rank = new Map<string, number>();
  answers.forEach((a, ri) => {
    if (a.status !== "fulfilled") return;
    let n = 0;
    for (const c of a.value) {
      const k = key(c.title);
      if (!k || /^q\d+$/.test(k) || have.has(k) || closed.has(k) || seen.has(k)) continue;
      if (c.externalIds.youtube && haveVideo.has(c.externalIds.youtube)) continue; // already kept, under any title
      seen.add(k);
      const id = `c${cands.length}`;
      cands.push({ id, kind: c.kind, title: c.title, year: c.year, tags: c.tags ?? [], createdAt: now, candidate: c, route: routes[ri] });
      const facts = [...(c.tags ?? []), c.attributes.artist, c.attributes.author, c.attributes.channel, c.subtitle]
        .filter((v): v is string => typeof v === "string" && !!v.trim());
      const affinity = mediumAffinity(c.kind, facts, things);
      rank.set(id, routes[ri].weight + 0.35 * affinity - Math.min(2,dismissedChannels.get(String(c.attributes.channelId))??0)*0.5 - n++ * 0.15);
    }
  });
  // Outside the archive, a kind the person has not kept yet is not shut out: when it was reached along one of their
  // own threads it gets a small standing share, so a new archive is not locked into the form of its first source.
  const open = new Map(p.kinds);
  for (const c of cands) if (!c.route.unseen && !(open.get(c.kind) ?? 0)) open.set(c.kind, STANDING_SHARE);
  const total = [...open.values()].reduce((a, n) => a + n, 0) || 1;
  for (const [k, n] of open) open.set(k, n / total);
  const shown = mirror(cands, { ...p, kinds: open }, { slots: limit, unseenShare: share, now, rank, bridges: new Set(cands.filter((c) => c.route.unseen).map((c) => c.id)) });
  const items: DiscoverItem[] = [];
  for (const s of shown) {
    const { candidate: c, route } = s.thing;
    let id = waiting.get(identity(c));
    if (!id) {
      id = newId("rec");
      await db.insert(schema.recommendations).values({ id, workspaceId, mode: route.mode, candidate: c as unknown as Record<string, unknown>, reason: route.reason, evidence: route.evidence, provider: c.provider });
    }
    items.push({ id, mode: route.mode, role: s.role, candidate: c, reason: route.reason, evidence: route.evidence, provider: c.provider });
  }
  return { items, note: failed && !items.length ? "providers" : undefined };
}

export async function recentRecommendations(workspaceId: string, limit = 24) {
  const db = await getDb();
  return db.select().from(schema.recommendations).where(and(eq(schema.recommendations.workspaceId, workspaceId), eq(schema.recommendations.status, "new"))).orderBy(desc(schema.recommendations.createdAt)).limit(limit);
}
