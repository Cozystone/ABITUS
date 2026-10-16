/**
 * Discovery engine (MVP): three modes with explicit reasons and evidence.
 *  - adjacent: WORLD-graph neighbours of liked/saved items not yet in the archive (via provider facts; e.g. same director, same genre)
 *  - cross_domain: a shared attribute/genre/movement bridging two different kinds, then a provider lookup in a third kind
 *  - serendipity: a random Wikidata item from an under-represented kind, labelled as such
 * Candidates are provider-sourced (never invented). When providers fail, the mode reports it.
 */
import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { searchWikidata, relatedByProperty, releaseGroupsByArtist } from "@/lib/providers";
import type { EntityCandidate } from "@/lib/providers";
import type { DiscoverMode, Entity } from "@/lib/db/schema";
import { listEntities, listRelations } from "./workspace";

export interface DiscoverItem {
  id: string;
  mode: DiscoverMode;
  candidate: EntityCandidate;
  reason: string;
  evidence: { entityIds: string[]; detail: string };
  provider: string;
}

const KINDS: Entity["kind"][] = ["film", "music", "album", "artist", "place", "object", "artwork", "person", "brand", "food"];

function pick<T>(arr: T[], seed: number): T | undefined {
  if (!arr.length) return undefined;
  return arr[Math.abs(seed) % arr.length];
}

export async function discover(workspaceId: string, mode: DiscoverMode, seed = Date.now()): Promise<{ items: DiscoverItem[]; note?: string }> {
  const db = await getDb();
  const entities = await listEntities(workspaceId, { limit: 300, includeFactNodes: true });
  const visible = entities.filter((e) => e.privacy !== "excluded_from_ai");
  const saved = visible.filter((e) => !(e.attributes as { isFactNode?: boolean }).isFactNode);
  if (saved.length === 0) return { items: [], note: "Save a few things first — discovery starts from what you already keep." };
  const have = new Set(saved.map((e) => e.title.toLowerCase()));
  const relations = await listRelations(workspaceId);
  const titles = new Map(entities.map((e) => [e.id, e]));
  const items: DiscoverItem[] = [];
  const errors: string[] = [];

  const push = async (cands: EntityCandidate[], reason: string, evidence: DiscoverItem["evidence"], max: number) => {
    for (const c of cands.filter((c) => !have.has(c.title.toLowerCase())).slice(0, max)) {
      const id = newId("rec");
      await db.insert(schema.recommendations).values({ id, workspaceId, mode, candidate: c as unknown as Record<string, unknown>, reason, evidence, provider: c.provider });
      items.push({ id, mode, candidate: c, reason, evidence, provider: c.provider });
    }
  };

  if (mode === "adjacent") {
    // Follow WORLD facts: pick hub nodes (director, artist, genre, movement…) that several saved items point to,
    // then ask the provider's graph for other works attached to the same hub (SPARQL / MusicBrainz browse).
    const SYMMETRIC = new Set(["same_era", "related_to", "placed_near", "grouped_with", "connected"]);
    const worldRels = relations.filter((r) => r.layer === "world" && r.status !== "rejected" && !SYMMETRIC.has(r.predicate));
    const hubs = new Map<string, { e: Entity; subjects: Set<string>; predicates: Set<string> }>();
    for (const r of worldRels) {
      const t = titles.get(r.toEntityId);
      const s = titles.get(r.fromEntityId);
      if (!t || !s || s.privacy === "excluded_from_ai") continue;
      if (!(t.attributes as { isFactNode?: boolean }).isFactNode) continue; // hubs are provider fact nodes, not saved items
      const g = hubs.get(t.id) ?? { e: t, subjects: new Set(), predicates: new Set() };
      g.subjects.add(r.fromEntityId);
      g.predicates.add(r.predicate);
      hubs.set(t.id, g);
    }
    const ranked = [...hubs.values()]
      .filter((g) => g.e.externalIds.wikidata || g.e.externalIds.musicbrainz)
      .sort((a, b) => b.subjects.size - a.subjects.size || (seed % 7) - 3);
    if (!ranked.length) return { items, note: "No provider-linked world facts yet. Save music, films, people or places from a provider so adjacency has a graph to follow." };
    const chosen = ranked.slice(0, 3);
    for (const g of chosen) {
      const subjectIds = [...g.subjects];
      const subj = subjectIds.map((s) => titles.get(s)?.title).filter(Boolean).join(", ");
      try {
        let cands: EntityCandidate[] = [];
        if (g.e.externalIds.musicbrainz && g.e.kind === "artist") cands = await releaseGroupsByArtist(g.e.externalIds.musicbrainz, 6);
        else if (g.e.externalIds.wikidata) {
          for (const p of g.predicates) {
            cands.push(...(await relatedByProperty(g.e.externalIds.wikidata, p, 6)));
            if (cands.length >= 6) break;
          }
        }
        if (!cands.length) cands = (await searchWikidata(g.e.title, 5)).filter((c) => c.title.toLowerCase() !== g.e.title.toLowerCase());
        // attach the hub's real title to the world fact so saving the suggestion links it back into the graph
        for (const c of cands) for (const f of c.worldFacts ?? []) if (!f.objectTitle) f.objectTitle = g.e.title;
        const preds = [...g.predicates].map((p) => p.replace(/_/g, " ")).join("/");
        await push(
          cands,
          `${subj} ${subjectIds.length > 1 ? "all point" : "points"} to ${g.e.title} (${preds}); this is another work attached to the same node.`,
          { entityIds: [...subjectIds, g.e.id], detail: `${subjectIds.length} saved item(s) → ${g.e.title} via ${preds}` },
          2,
        );
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
  }

  if (mode === "cross_domain") {
    // find an attribute value shared by items of different kinds; search for it in a kind the user lacks
    const kindsHave = new Set(saved.map((e) => e.kind));
    const attrIndex = new Map<string, Entity[]>();
    for (const e of saved) {
      for (const [k, v] of Object.entries(e.attributes ?? {})) {
        const vals = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
        for (const val of vals) if (typeof val === "string" && val.length > 2 && !["url", "text"].includes(k)) attrIndex.set(`${k}:${val}`, [...(attrIndex.get(`${k}:${val}`) ?? []), e]);
      }
      for (const t of e.tags ?? []) attrIndex.set(`tag:${t}`, [...(attrIndex.get(`tag:${t}`) ?? []), e]);
    }
    const bridges = [...attrIndex.entries()].filter(([, es]) => new Set(es.map((e) => e.kind)).size >= 2);
    const bridge = pick(bridges, seed) ?? pick([...attrIndex.entries()].filter(([, es]) => es.length >= 1), seed);
    if (!bridge) return { items, note: "Cross-domain discovery needs items with attributes (genre, movement, material…). Save from a provider." };
    const [key, es] = bridge;
    const val = key.split(":").slice(1).join(":");
    const missingKind = KINDS.find((k) => !kindsHave.has(k)) ?? "artwork";
    try {
      const cands = (await searchWikidata(`${val} ${missingKind}`, 6)).filter((c) => c.kind !== es[0].kind && !/^Q\d+$/.test(c.title));
      await push(
        cands,
        `Bridge "${val}" connects your ${[...new Set(es.map((e) => e.kind))].join(" and ")}; here is where it leads in ${missingKind}.`,
        { entityIds: es.map((e) => e.id), detail: `shared ${key.split(":")[0]} = ${val}` },
        4,
      );
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  if (mode === "serendipity") {
    const kindsHave = new Map<string, number>();
    for (const e of saved) kindsHave.set(e.kind, (kindsHave.get(e.kind) ?? 0) + 1);
    const under = KINDS.filter((k) => !kindsHave.has(k));
    const kind = pick(under.length ? under : KINDS, seed)!;
    const prompts: Record<string, string[]> = {
      film: ["Iranian cinema", "Japanese new wave film", "Senegalese film", "Czech animated film", "silent comedy film"],
      music: ["Ethiopian jazz", "Brazilian tropicália", "minimal techno", "Japanese ambient 1980s", "Malian blues"],
      album: ["dub album 1970s", "bossa nova album", "post-punk album 1979", "free jazz album"],
      artist: ["kora player", "shoegaze band", "Cuban son group", "experimental electronic musician"],
      place: ["brutalist library", "onsen town", "modernist garden", "public bathhouse", "night market"],
      object: ["Bauhaus lamp", "Shaker chair", "rangefinder camera", "Japanese joinery", "Memphis design object"],
      artwork: ["light and space installation", "Korean dansaekhwa painting", "Bauhaus textile", "Italian arte povera"],
      person: ["Japanese architect", "Finnish designer", "Nigerian novelist", "Ghanaian photographer"],
      brand: ["Italian typewriter manufacturer", "Danish furniture maker", "Japanese stationery brand"],
      food: ["Georgian cuisine dish", "Oaxacan dish", "fermented tea", "Ethiopian bread"],
    };
    const q = pick(prompts[kind] ?? ["cultural movement"], seed >> 3)!;
    try {
      const cands = await searchWikidata(q, 5);
      await push(cands, `Serendipity: you have ${kindsHave.get(kind) ?? 0} ${kind} items, so here is something from outside your usual range (“${q}”).`, { entityIds: [], detail: `kind coverage gap: ${kind}` }, 4);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }

  return { items, note: errors.length ? `Some providers failed: ${errors.join("; ")}` : undefined };
}

export async function recentRecommendations(workspaceId: string, limit = 24) {
  const db = await getDb();
  return db.select().from(schema.recommendations).where(and(eq(schema.recommendations.workspaceId, workspaceId), isNull(sql`null`))).orderBy(desc(schema.recommendations.createdAt)).limit(limit);
}
