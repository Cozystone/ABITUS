/**
 * A synthetic world for testing taste ranking offline. Pure and seeded: no network, no database, no model.
 *
 * Hidden truth (the ranker never sees it): every work belongs to one or two latent topics, every person has a few
 * interests whose weights drift over time, and each person has a private like or dislike for individual works.
 *
 * What the ranker sees is deliberately poor, the way real catalogues are: many works carry no tag at all, tags have
 * synonyms and are shared between unrelated topics, generic tags are everywhere, some tags are wrong, a creator is
 * often missing. A person's archive mixes things chosen by taste (hand picks, likes, named playlists) with things
 * that say little (a save-for-later pile), plus boards and a few dismissals.
 *
 * Synthetic people are only ever used to compare ranking rules and to set global constants. Nothing about one
 * person ever enters another person's ranking (docs/ENGINE.md).
 */

export interface Work {
  id: string;
  title: string;
  kind: string;
  tags: string[];
  attributes: Record<string, unknown>;
  /** hidden: latent topic mixture. Never read by a ranker. */
  truth: [number, number][];
}

export interface KeptWork extends Work {
  keptAt: Date;
  boards: string[];
}

export interface Person {
  id: string;
  archive: KeptWork[];
  dismissed: Work[];
  /** candidates to rank, none of them in the archive */
  pool: Work[];
  /** hidden: current interest weight per topic, sums to 1 */
  now: Map<number, number>;
  /** hidden: relevance of each pool work, 0..1 */
  relevance: Map<string, number>;
  /** how this person's archive was built */
  profile: "hand" | "mixed" | "import" | "cold";
}

export interface WorldOptions {
  seed: number;
  topics?: number;
  /** share of works with no tag at all */
  untagged?: number;
  /** share of tags that are wrong */
  wrongTags?: number;
  /** share of works with no creator */
  noCreator?: number;
  poolSize?: number;
  /** strength of the private per-work taste nobody can predict */
  idiosyncrasy?: number;
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MEDIA = ["film", "music", "image", "text", "video", "place", "object"] as const;
const GENERIC = ["culture", "art", "design", "photography", "history", "life"];

interface Topic {
  words: string[];
  creators: string[];
  media: number[];
}

export function makeWorld(opts: WorldOptions) {
  const o = { topics: 48, untagged: 0.3, wrongTags: 0.08, noCreator: 0.3, poolSize: 160, idiosyncrasy: 0.25, ...opts };
  const r = rng(o.seed);
  const int = (n: number) => Math.floor(r() * n);
  const choose = <T>(list: readonly T[]) => list[int(list.length)];
  /** Zipf-like index: a few entries are common, most are rare. */
  const zipf = (n: number) => Math.min(n - 1, Math.floor(Math.pow(r(), 2.2) * n));
  const weighted = (w: number[]) => {
    let x = r() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i++) if ((x -= w[i]) <= 0) return i;
    return w.length - 1;
  };

  // words shared between unrelated topics (ambiguity), on top of each topic's own
  const shared = Array.from({ length: 30 }, (_, i) => `shared${i}`);
  const topics: Topic[] = Array.from({ length: o.topics }, (_, t) => {
    const media = MEDIA.map(() => Math.pow(r(), 3));
    media[int(MEDIA.length)] += 1.2;
    return {
      words: [...Array.from({ length: 14 }, (_, i) => `t${t}w${i}`), choose(shared), choose(shared), choose(shared)],
      creators: Array.from({ length: 18 }, (_, i) => `maker${t}-${i}`),
      media,
    };
  });

  let serial = 0;
  function work(main: number, secondary?: number): Work {
    const id = `w${serial++}`;
    const topic = topics[main];
    const truth: [number, number][] = secondary === undefined ? [[main, 1]] : [[main, 0.7], [secondary, 0.3]];
    const tags: string[] = [];
    if (r() > o.untagged) {
      const n = 1 + int(3);
      for (let i = 0; i < n; i++) {
        const from = secondary !== undefined && r() < 0.3 ? topics[secondary] : topic;
        tags.push(r() < o.wrongTags ? choose(topics[int(o.topics)].words) : from.words[zipf(from.words.length)]);
      }
    }
    if (r() < 0.35) tags.push(GENERIC[zipf(GENERIC.length)]);
    const kind = MEDIA[weighted(topic.media)];
    const attributes: Record<string, unknown> = {};
    if (r() > o.noCreator) {
      const maker = r() < 0.04 ? choose(topics[int(o.topics)].creators) : topic.creators[zipf(topic.creators.length)];
      // catalogues disagree about where the maker is written
      attributes[kind === "video" ? "channel" : kind === "text" ? "author" : "artist"] = maker;
    }
    return { id, title: `${id} untitled`, kind, tags: [...new Set(tags)], attributes, truth };
  }

  function person(index: number): Person {
    const pr = r();
    const profile: Person["profile"] = pr < 0.15 ? "cold" : pr < 0.4 ? "hand" : pr < 0.75 ? "mixed" : "import";
    const k = 2 + int(4);
    const mine: number[] = [];
    while (mine.length < k) {
      const t = int(o.topics);
      if (!mine.includes(t)) mine.push(t);
    }
    const draw = () => {
      const w = mine.map(() => -Math.log(1 - r()));
      const s = w.reduce((a, b) => a + b, 0);
      return w.map((x) => x / s);
    };
    const early = draw();
    const lateRaw = draw();
    // interests drift: today is part of what it was and part something new
    const late = early.map((x, i) => 0.55 * x + 0.45 * lateRaw[i]);
    const now = new Map(mine.map((t, i) => [t, late[i]]));
    const own = new Map<string, number>(); // private taste for individual works
    const private_ = (w: Work) => {
      if (!own.has(w.id)) own.set(w.id, 1 + (r() * 2 - 1) * o.idiosyncrasy);
      return own.get(w.id)!;
    };

    const size = profile === "cold" ? 1 + int(4) : profile === "hand" ? 6 + int(60) : profile === "mixed" ? 20 + int(140) : 60 + int(340);
    const nowDate = Date.UTC(2026, 11, 1);
    const archive: KeptWork[] = [];
    const interestAt = (age: number) => {
      const mix = Math.min(1, age / 365);
      return mine.map((_, i) => late[i] * (1 - mix) + early[i] * mix);
    };
    const laterShare = profile === "import" ? r() * 0.5 : profile === "mixed" ? r() * 0.25 : 0;
    // a save-for-later pile is often about whatever came by, concentrated on a couple of passing topics
    const passing = [int(o.topics), int(o.topics)];
    const boards = Array.from({ length: 1 + int(4) }, (_, i) => ({ name: `b${index}-${i}`, a: weighted(late), b: r() < 0.3 ? weighted(late) : -1 }));
    for (let i = 0; i < size; i++) {
      const age = Math.floor(Math.pow(r(), 1.4) * 540);
      const keptAt = new Date(nowDate - age * 864e5);
      const isLater = r() < laterShare;
      const interest = weighted(interestAt(age));
      const main = isLater && r() < 0.75 ? choose([...passing, int(o.topics)]) : mine[interest];
      let w = work(main, r() < 0.2 ? choose(mine) : undefined);
      // what a person chose by taste leans to works they privately like
      if (!isLater && private_(w) < 1 && r() < 0.5) w = work(main);
      const a = w.attributes;
      const imported = profile === "import" ? r() < 0.97 : profile === "mixed" ? r() < 0.6 : false;
      if (isLater) Object.assign(a, { playlist: "Watch later", playlists: ["Watch later"], addedAt: keptAt.toISOString(), importJobId: "imp" });
      else if (imported) {
        if (r() < 0.65) Object.assign(a, { liked: true, playlist: "Liked videos", addedAt: keptAt.toISOString(), importJobId: "imp" });
        else Object.assign(a, { playlist: `list${interest}`, playlists: [`list${interest}`], addedAt: keptAt.toISOString(), importJobId: "imp" });
      } else if (r() < 0.5) a.picked = true;
      const on: string[] = [];
      if (!imported && !isLater && r() < 0.35) {
        const fit = boards.filter((b) => mine[b.a] === main || (b.b >= 0 && mine[b.b] === main));
        if (fit.length) on.push(choose(fit).name);
      }
      archive.push({ ...w, keptAt, boards: on });
    }

    const disliked = Array.from({ length: 2 }, () => int(o.topics)).filter((t) => !mine.includes(t));
    // most refusals are of things from elsewhere, but people also pass on single works inside what they love
    const dismissed = r() < 0.55 ? Array.from({ length: 1 + int(8) }, () => work(r() < 0.4 ? mine[weighted(late)] : disliked.length ? choose(disliked) : int(o.topics))) : [];

    // the pool: what providers might bring back. Some of it fits, much of it does not, and the passing and
    // disliked topics are in it too, because retrieval cannot know better.
    const pool: Work[] = [];
    const relevance = new Map<string, number>();
    const top = Math.max(...late);
    for (let i = 0; i < o.poolSize; i++) {
      const x = r();
      const main = x < 0.3 ? mine[weighted(late.map((v) => v + 0.12))] : x < 0.4 && laterShare > 0 ? choose(passing) : x < 0.46 && disliked.length ? choose(disliked) : int(o.topics);
      const w = work(main, r() < 0.2 ? int(o.topics) : undefined);
      pool.push(w);
      const fit = w.truth.reduce((a, [t, share]) => a + share * ((now.get(t) ?? 0) / top), 0);
      relevance.set(w.id, fit <= 0 ? 0 : Math.max(0, Math.min(1, Math.sqrt(fit) * private_(w))));
    }
    return { id: `p${index}`, archive, dismissed, pool, now, relevance, profile };
  }

  return { person, topics: o.topics };
}
