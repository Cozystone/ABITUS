/**
 * Wikidata (CC0): entity search + claims for films, people, artworks, places, objects, brands.
 * No key; UA required. Used as the universal fallback and as the WORLD graph fact source.
 */
import { fetchJson, rateLimit } from "./types";
import type { EntityCandidate, WorldFact } from "./types";
import type { EntityKind } from "@/lib/db/schema";

const API = "https://www.wikidata.org/w/api.php";

/** Property → ABITUS predicate + object kind. Only a curated subset is turned into world facts. */
const PROPS: Record<string, { predicate: string; kind: EntityKind }> = {
  P57: { predicate: "directed_by", kind: "person" },
  P58: { predicate: "written_by", kind: "person" },
  P161: { predicate: "cast_member", kind: "person" },
  P86: { predicate: "composed_by", kind: "person" },
  P136: { predicate: "has_genre", kind: "object" },
  P495: { predicate: "country_of_origin", kind: "place" },
  P170: { predicate: "created_by", kind: "person" },
  P84: { predicate: "designed_by", kind: "person" },
  P287: { predicate: "designed_by", kind: "person" },
  P135: { predicate: "movement", kind: "object" },
  P186: { predicate: "made_of", kind: "object" },
  P176: { predicate: "manufactured_by", kind: "brand" },
  P127: { predicate: "owned_by", kind: "brand" },
  P149: { predicate: "architectural_style", kind: "object" },
  P131: { predicate: "located_in", kind: "place" },
  P17: { predicate: "country", kind: "place" },
  P106: { predicate: "occupation", kind: "object" },
  P737: { predicate: "influenced_by", kind: "person" },
  P941: { predicate: "inspired_by", kind: "object" },
  P144: { predicate: "based_on", kind: "object" },
  P31: { predicate: "instance_of", kind: "object" },
  P279: { predicate: "subclass_of", kind: "object" },
  P921: { predicate: "main_subject", kind: "object" },
  P276: { predicate: "location", kind: "place" },
};
const DATE_PROPS = ["P577", "P571", "P569", "P580", "P1191"]; // publication, inception, birth, start, first performance

interface WbSearch {
  search: { id: string; label: string; description?: string }[];
}
interface Claim {
  mainsnak: { datavalue?: { value: unknown; type: string } };
}
interface WbEntity {
  id: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  claims?: Record<string, Claim[]>;
}

function kindFromInstanceOf(labels: string[], description = ""): EntityKind {
  const d = (labels.join(" ") + " " + description).toLowerCase();
  if (/\bfilm\b|movie|feature film|animated/.test(d)) return "film";
  if (/album|single|song|musical work|composition|track/.test(d)) return /album/.test(d) ? "album" : "music";
  if (/band|musician|singer|rapper|composer|musical group|dj\b/.test(d)) return "artist";
  if (/human|person|designer|architect|painter|writer|director|actor|photographer/.test(d)) return "person";
  if (/painting|sculpture|artwork|installation|photograph\b/.test(d)) return "artwork";
  if (/building|museum|city|café|cafe|park|restaurant|street|district|neighbourhood|neighborhood|island|hotel/.test(d)) return "place";
  if (/brand|company|manufacturer|enterprise|business/.test(d)) return "brand";
  if (/dish|food|cuisine|beverage|drink|wine|cocktail/.test(d)) return "food";
  if (/chair|lamp|furniture|camera|object|product|typeface|font|car|watch|bicycle|instrument/.test(d)) return "object";
  if (/television series|video game|web series/.test(d)) return "video";
  return "object";
}

/** ABITUS predicate → Wikidata property, for "other works connected through this node" queries. */
const PREDICATE_TO_PROP: Record<string, string> = Object.fromEntries(Object.entries(PROPS).map(([p, d]) => [d.predicate, p]));

const SPARQL = "https://query.wikidata.org/sparql";

/**
 * Works that share a property value with the user's items, e.g. other films where P57 (director) = Qxxx.
 * Real graph adjacency, not text search. Returns [] on any failure so callers can fall back.
 */
export async function relatedByProperty(qid: string, predicate: string, limit = 8): Promise<EntityCandidate[]> {
  const prop = PREDICATE_TO_PROP[predicate];
  if (!prop || !/^Q\d+$/.test(qid)) return [];
  await rateLimit("query.wikidata.org", 600);
  const query = `SELECT ?item ?itemLabel ?itemDescription ?date ?image ?class ?classLabel WHERE {
  ?item wdt:${prop} wd:${qid} .
  OPTIONAL { ?item wdt:P577 ?date } OPTIONAL { ?item wdt:P571 ?date } OPTIONAL { ?item wdt:P18 ?image } OPTIONAL { ?item wdt:P31 ?class }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT ${limit * 3}`;
  const data = await fetchJson<{ results: { bindings: Record<string, { value: string }>[] } }>(`${SPARQL}?format=json&query=${encodeURIComponent(query)}`, {}, 12000);
  const seen = new Set<string>();
  const out: EntityCandidate[] = [];
  for (const b of data.results.bindings) {
    const id = b.item.value.split("/").pop()!;
    if (seen.has(id)) continue;
    const label = b.itemLabel?.value;
    if (!label || /^Q\d+$/.test(label)) continue;
    seen.add(id);
    const description = b.itemDescription?.value;
    const kind = kindFromInstanceOf([b.classLabel?.value ?? ""], description);
    const y = b.date?.value?.match(/^(\d{4})/)?.[1];
    out.push({
      kind,
      title: label,
      subtitle: description,
      description,
      year: y ? parseInt(y, 10) : undefined,
      externalIds: { wikidata: id },
      attributes: { instanceOf: b.classLabel?.value ? [b.classLabel.value] : [] },
      coverUrl: b.image?.value ? `${b.image.value}?width=600` : undefined,
      provider: "wikidata",
      providerUrl: `https://www.wikidata.org/wiki/${id}`,
      confidence: 0.85,
      worldFacts: [{ predicate, objectTitle: "", objectKind: PROPS[prop].kind, objectExternalIds: { wikidata: qid } }],
    });
    if (out.length >= limit) break;
  }
  return out;
}

export async function searchWikidata(query: string, limit = 6): Promise<EntityCandidate[]> {
  await rateLimit("wikidata.org", 250);
  const lang = /[가-힣]/.test(query) ? "ko" : "en";
  const s = await fetchJson<WbSearch>(
    `${API}?action=wbsearchentities&search=${encodeURIComponent(query)}&language=${lang}&uselang=${lang}&type=item&limit=${limit}&format=json&origin=*`,
  );
  const ids = (s.search ?? []).map((r) => r.id);
  if (!ids.length) return [];
  await rateLimit("wikidata.org", 250);
  const ents = await fetchJson<{ entities: Record<string, WbEntity> }>(
    `${API}?action=wbgetentities&ids=${ids.join("|")}&props=labels|descriptions|claims&languages=ko|en&format=json&origin=*`,
  );
  // Resolve labels for linked items in one call
  const linked = new Set<string>();
  for (const e of Object.values(ents.entities)) {
    for (const [p, claims] of Object.entries(e.claims ?? {})) {
      if (!PROPS[p] && p !== "P31") continue;
      for (const c of claims.slice(0, 5)) {
        const v = c.mainsnak.datavalue?.value as { id?: string } | undefined;
        if (v?.id) linked.add(v.id);
      }
    }
  }
  const labelMap = new Map<string, string>();
  const linkedIds = [...linked].slice(0, 50);
  if (linkedIds.length) {
    await rateLimit("wikidata.org", 250);
    const l = await fetchJson<{ entities: Record<string, WbEntity> }>(
      `${API}?action=wbgetentities&ids=${linkedIds.join("|")}&props=labels&languages=en&format=json&origin=*`,
    );
    for (const [id, e] of Object.entries(l.entities)) labelMap.set(id, e.labels?.en?.value ?? id);
  }
  const out: EntityCandidate[] = [];
  let rank = 0;
  for (const id of ids) {
    const e = ents.entities[id];
    if (!e) continue;
    const title = e.labels?.[lang]?.value ?? e.labels?.en?.value;
    if (!title) continue; // unlabeled items are not useful to a person
    const description = e.descriptions?.[lang]?.value ?? e.descriptions?.en?.value;
    const claims = e.claims ?? {};
    const instanceLabels = (claims.P31 ?? []).map((c) => labelMap.get((c.mainsnak.datavalue?.value as { id?: string })?.id ?? "") ?? "").filter(Boolean);
    const kind = kindFromInstanceOf(instanceLabels, description);
    let y: number | undefined;
    for (const dp of DATE_PROPS) {
      const v = claims[dp]?.[0]?.mainsnak.datavalue?.value as { time?: string } | undefined;
      const m = v?.time?.match(/^[+-](\d{4})/);
      if (m) {
        y = parseInt(m[1], 10);
        break;
      }
    }
    const facts: WorldFact[] = [];
    const attributes: Record<string, unknown> = { instanceOf: instanceLabels, descriptionKo:e.descriptions?.ko?.value };
    for (const [p, def] of Object.entries(PROPS)) {
      if (p === "P31" || p === "P279") continue;
      const vals = (claims[p] ?? [])
        .slice(0, 4)
        .map((c) => (c.mainsnak.datavalue?.value as { id?: string })?.id)
        .filter((x): x is string => !!x);
      if (!vals.length) continue;
      attributes[def.predicate] = vals.map((v) => labelMap.get(v) ?? v);
      for (const v of vals) facts.push({ predicate: def.predicate, objectTitle: labelMap.get(v) ?? v, objectKind: def.kind, objectExternalIds: { wikidata: v } });
    }
    const img = (claims.P18?.[0]?.mainsnak.datavalue?.value as string | undefined);
    const coverUrl = img ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(img)}?width=600` : undefined;
    out.push({
      kind,
      title,
      subtitle: description,
      description,
      year: y,
      externalIds: { wikidata: id },
      attributes,
      tags: instanceLabels.slice(0, 3),
      coverUrl,
      provider: "wikidata",
      providerUrl: `https://www.wikidata.org/wiki/${id}`,
      confidence: Math.max(0.3, 0.95 - rank * 0.1),
      worldFacts: facts,
    });
    rank++;
  }
  return out;
}
