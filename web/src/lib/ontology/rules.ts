/**
 * Rule-based relation candidate extraction (pure, tested).
 * Produces INTERPRETATION-layer candidates with explicit evidence, derived only from WORLD facts and attributes.
 * This is the zero-key baseline; the LLM provider adds hypotheses on top and is clearly labeled separately.
 */
import type { Entity, Relation } from "@/lib/db/schema";

export interface RelationCandidate {
  fromEntityId: string;
  toEntityId: string;
  predicate: "shared_maker" | "shared_attribute" | "same_era" | "placed_near" | "semantically_similar";
  layer: "interpretation" | "world" | "personal";
  confidence: number;
  evidence: { kind: string; detail: string; via?: string[] };
}

type Lite = Pick<Entity, "id" | "kind" | "title" | "year" | "tags" | "attributes">;

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Internal bookkeeping keys that must never count as shared cultural attributes. */
const IGNORED_ATTRS = new Set(["derivedFrom", "isFactNode", "instanceOf", "url", "text", "oembed", "thumbKey", "displayKey", "mime", "width", "height", "siteName", "ogType", "author", "durationMs", "releaseId"]);
/** Tags that merely restate the kind carry no taste signal ("film" shared by two films). */
const GENERIC_TAGS = new Set(["film", "movie", "feature film", "album", "song", "single", "recording", "track", "human", "person", "place", "object", "artwork", "painting", "building", "city", "brand", "book", "video", "music"]);

function isFactNode(e: Lite): boolean {
  return !!(e.attributes as { isFactNode?: boolean } | null)?.isFactNode;
}

function attrStrings(e: Lite): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const [k, v] of Object.entries(e.attributes ?? {})) {
    if (IGNORED_ATTRS.has(k)) continue;
    const vals = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
    const set = new Set(vals.filter((x): x is string => typeof x === "string" && x.length > 1).map(normalize));
    if (set.size) out.set(k, set);
  }
  return out;
}

export function ruleCandidates(entities: Lite[], worldRelations: Pick<Relation, "fromEntityId" | "toEntityId" | "predicate">[]): RelationCandidate[] {
  const out: RelationCandidate[] = [];
  const seen = new Set<string>();
  const key = (a: string, b: string, p: string) => [a, b].sort().join("|") + "|" + p;

  // 1) Shared maker via WORLD graph: A -created_by-> M <-created_by- B
  const byTarget = new Map<string, { from: string; predicate: string }[]>();
  const makerPreds = new Set(["created_by", "directed_by", "written_by", "composed_by", "performed_by", "designed_by", "manufactured_by", "cast_member"]);
  for (const r of worldRelations) {
    if (!makerPreds.has(r.predicate)) continue;
    const list = byTarget.get(r.toEntityId) ?? [];
    list.push({ from: r.fromEntityId, predicate: r.predicate });
    byTarget.set(r.toEntityId, list);
  }
  const titles = new Map(entities.map((e) => [e.id, e.title]));
  for (const [target, list] of byTarget) {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i].from, b = list[j].from;
        if (a === b) continue;
        const k = key(a, b, "shared_maker");
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({
          fromEntityId: a, toEntityId: b, predicate: "shared_maker", layer: "interpretation", confidence: 0.9,
          evidence: { kind: "world_path", detail: `${titles.get(a) ?? a} —${list[i].predicate}→ ${titles.get(target) ?? target} ←${list[j].predicate}— ${titles.get(b) ?? b}`, via: [target] },
        });
      }
  }

  // 2) Shared attribute / tag across DIFFERENT kinds (cross-domain is the interesting case).
  //    Only items the user actually saved take part; provider fact nodes are connective tissue, not taste.
  const saved = entities.filter((e) => !isFactNode(e));
  const attrs = saved.map((e) => ({ e, a: attrStrings(e), tags: new Set((e.tags ?? []).map(normalize).filter((t) => !GENERIC_TAGS.has(t) && t !== e.kind)) }));
  for (let i = 0; i < attrs.length; i++)
    for (let j = i + 1; j < attrs.length; j++) {
      const A = attrs[i], B = attrs[j];
      const shared: string[] = [];
      for (const [k, setA] of A.a) {
        const setB = B.a.get(k);
        if (!setB) continue;
        for (const v of setA) if (setB.has(v)) shared.push(`${k}=${v}`);
      }
      for (const t of A.tags) if (B.tags.has(t)) shared.push(`tag=${t}`);
      if (!shared.length) continue;
      const k = key(A.e.id, B.e.id, "shared_attribute");
      if (seen.has(k)) continue;
      seen.add(k);
      const crossDomain = A.e.kind !== B.e.kind;
      out.push({
        fromEntityId: A.e.id, toEntityId: B.e.id, predicate: "shared_attribute", layer: "interpretation",
        confidence: Math.min(0.85, 0.4 + shared.length * 0.15 + (crossDomain ? 0.1 : 0)),
        evidence: { kind: "shared_attribute", detail: shared.slice(0, 4).join(", ") + (crossDomain ? " (across domains)" : "") },
      });
    }

  // 3) Same era (same decade) — WORLD layer, weak but factual; saved items only.
  // Bounded: every pair inside a decade is quadratic noise (3,000+ rows in a 250-item archive), so each item keeps at
  // most ERA_MAX partners — other domains first, then the closest years.
  const ERA_MAX = 6;
  const eraCount = new Map<string, number>();
  for (const a of saved) {
    if (!a.year) continue;
    const decade = Math.floor(a.year / 10);
    const partners = saved
      .filter((b) => b.id !== a.id && !!b.year && Math.floor(b.year / 10) === decade)
      .sort((p, q) => Number(p.kind === a.kind) - Number(q.kind === a.kind) || Math.abs(p.year! - a.year!) - Math.abs(q.year! - a.year!) || p.title.localeCompare(q.title));
    for (const b of partners) {
      if ((eraCount.get(a.id) ?? 0) >= ERA_MAX) break;
      if ((eraCount.get(b.id) ?? 0) >= ERA_MAX) continue;
      const k = key(a.id, b.id, "same_era");
      if (seen.has(k)) continue;
      seen.add(k);
      eraCount.set(a.id, (eraCount.get(a.id) ?? 0) + 1);
      eraCount.set(b.id, (eraCount.get(b.id) ?? 0) + 1);
      out.push({
        fromEntityId: a.id, toEntityId: b.id, predicate: "same_era", layer: "world", confidence: 0.6,
        evidence: { kind: "year", detail: `${a.year} and ${b.year} (${decade * 10}s)` },
      });
    }
  }
  return out;
}

/** Canvas proximity → PERSONAL "placed_near" candidates (user arrangement is a taste signal, not an AI inference). */
export function proximityCandidates(objects: { entityId: string | null; x: number; y: number; w: number; h: number }[], gap = 48): RelationCandidate[] {
  const out: RelationCandidate[] = [];
  const placed = objects.filter((o): o is typeof o & { entityId: string } => !!o.entityId);
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i], b = placed[j];
      if (a.entityId === b.entityId) continue;
      const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
      const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
      if (dx <= gap && dy <= gap) {
        out.push({
          fromEntityId: a.entityId, toEntityId: b.entityId, predicate: "placed_near", layer: "personal", confidence: 0.7,
          evidence: { kind: "canvas_proximity", detail: `gap ${Math.round(Math.hypot(dx, dy))}px` },
        });
      }
    }
  return out;
}
