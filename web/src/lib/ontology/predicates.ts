/**
 * ABITUS ontology — predicate vocabulary for the three graph layers.
 * WORLD: verifiable facts (from providers or the user). PERSONAL: user ↔ entity. INTERPRETATION: AI/rules hypotheses.
 */
import type { RelationLayer } from "@/lib/db/schema";

export interface PredicateDef {
  id: string;
  label: string;
  /** Korean label (the UI is Korean first). */
  ko?: string;
  layer: RelationLayer;
  symmetric?: boolean;
  description: string;
}

export const PREDICATES: PredicateDef[] = [
  // WORLD
  { id: "created_by", label: "created by", ko: "만든 이", layer: "world", description: "Work → maker" },
  { id: "directed_by", label: "directed by", ko: "감독", layer: "world", description: "Film → director" },
  { id: "written_by", label: "written by", ko: "글", layer: "world", description: "Work → writer" },
  { id: "composed_by", label: "composed by", ko: "작곡", layer: "world", description: "Work → composer" },
  { id: "performed_by", label: "performed by", ko: "연주", layer: "world", description: "Recording → artist" },
  { id: "cast_member", label: "features", ko: "출연", layer: "world", description: "Film → actor" },
  { id: "designed_by", label: "designed by", ko: "디자인", layer: "world", description: "Object/building → designer" },
  { id: "manufactured_by", label: "made by", ko: "제조", layer: "world", description: "Object → brand" },
  { id: "appears_on", label: "appears on", ko: "수록 앨범", layer: "world", description: "Track → album" },
  { id: "has_genre", label: "genre", ko: "장르", layer: "world", description: "Work → genre" },
  { id: "movement", label: "movement", ko: "사조", layer: "world", description: "Work/person → cultural movement" },
  { id: "architectural_style", label: "style", ko: "양식", layer: "world", description: "Building → style" },
  { id: "made_of", label: "made of", ko: "소재", layer: "world", description: "Object → material" },
  { id: "country_of_origin", label: "from", ko: "나라", layer: "world", description: "Work → country" },
  { id: "country", label: "country", ko: "나라", layer: "world", description: "Place/person → country" },
  { id: "located_in", label: "located in", ko: "위치", layer: "world", description: "Place → place" },
  { id: "location", label: "location", ko: "장소", layer: "world", description: "Artwork/event → place" },
  { id: "occupation", label: "occupation", ko: "직업", layer: "world", description: "Person → occupation" },
  { id: "influenced_by", label: "influenced by", ko: "영향", layer: "world", description: "Person/work → influence" },
  { id: "inspired_by", label: "inspired by", ko: "영감", layer: "world", description: "Work → inspiration" },
  { id: "based_on", label: "based on", ko: "원작", layer: "world", description: "Work → source work" },
  { id: "main_subject", label: "about", ko: "주제", layer: "world", description: "Work → subject" },
  { id: "instance_of", label: "is a", ko: "종류", layer: "world", description: "Entity → class" },
  { id: "same_era", label: "same era", ko: "같은 시대", layer: "world", symmetric: true, description: "Within the same decade" },
  { id: "part_of", label: "part of", ko: "속한 곳", layer: "world", description: "Entity → collection/whole" },
  { id: "related_to", label: "related to", ko: "관련", layer: "world", symmetric: true, description: "User-declared factual link" },
  // PERSONAL
  { id: "likes", label: "likes", ko: "좋아함", layer: "personal", description: "User → entity" },
  { id: "dislikes", label: "dislikes", ko: "싫어함", layer: "personal", description: "User → entity" },
  { id: "remembers", label: "remembers", ko: "기억함", layer: "personal", description: "User → place/experience" },
  { id: "interested_in", label: "interested in", ko: "관심", layer: "personal", description: "User → topic/person" },
  { id: "experienced", label: "experienced", ko: "경험함", layer: "personal", description: "User → activity" },
  { id: "placed_near", label: "placed near", ko: "가까이 둠", layer: "personal", symmetric: true, description: "User arranged these together on a canvas" },
  { id: "grouped_with", label: "grouped with", ko: "함께 묶음", layer: "personal", symmetric: true, description: "User grouped these" },
  { id: "connected", label: "connected", ko: "이음", layer: "personal", symmetric: true, description: "User drew a connector" },
  // INTERPRETATION
  { id: "shares_quality", label: "shares a quality with", ko: "닮은 결", layer: "interpretation", symmetric: true, description: "Hypothesised shared sensibility" },
  { id: "echoes", label: "echoes", ko: "울림", layer: "interpretation", symmetric: true, description: "Atmospheric/structural resonance" },
  { id: "contrasts", label: "contrasts with", ko: "대비", layer: "interpretation", symmetric: true, description: "Meaningful opposition" },
  { id: "shared_maker", label: "shares a maker with", ko: "같은 만든 이", layer: "interpretation", symmetric: true, description: "Derived from world facts" },
  { id: "shared_attribute", label: "shares an attribute with", ko: "같은 성질", layer: "interpretation", symmetric: true, description: "Derived from world facts" },
  { id: "semantically_similar", label: "reads similarly to", ko: "비슷하게 읽힘", layer: "interpretation", symmetric: true, description: "Embedding similarity (model recorded in evidence)" },
];

export const PREDICATE_BY_ID = new Map(PREDICATES.map((p) => [p.id, p]));

export function predicateLabel(id: string, locale: "ko" | "en" = "en"): string {
  const p = PREDICATE_BY_ID.get(id);
  if (locale === "ko") return p?.ko ?? p?.label ?? id.replace(/_/g, " ");
  return p?.label ?? id.replace(/_/g, " ");
}

/**
 * Evidence details are written by the rules in a compact machine form ("created_by=mark rothko (across domains)",
 * "cosine similarity 0.63 (ollama/nomic-embed-text) across domains", "1994 and 1995 (1990s)"). This turns them into a
 * sentence a person can read, in the UI language, without changing what is stored.
 */
export function humanizeEvidence(detail: string | null | undefined, locale: "ko" | "en" = "en"): string {
  if (!detail) return "";
  const ko = locale === "ko";
  let d = detail.trim();
  const across = /\(?across domains\)?/i.test(d);
  d = d.replace(/\s*\(?across domains\)?/i, "").trim();
  const sim = /^cosine similarity ([0-9.]+)\s*(?:\(([^)]+)\))?/i.exec(d);
  if (sim) {
    const model = sim[2] ? sim[2].split("/").pop() : null;
    return ko ? `임베딩 유사도 ${sim[1]}${model ? ` (${model})` : ""}${across ? ", 서로 다른 분야" : ""}` : `embedding similarity ${sim[1]}${model ? ` (${model})` : ""}${across ? ", across domains" : ""}`;
  }
  const era = /^(\d{4}) and (\d{4}) \((\d{4})s\)$/.exec(d);
  if (era) return ko ? `${era[1]}년과 ${era[2]}년, 같은 ${era[3]}년대` : `${era[1]} and ${era[2]}, both ${era[3]}s`;
  if (/=/.test(d)) {
    const parts = d.split(/,\s*/).map((part) => {
      const i = part.indexOf("=");
      if (i < 0) return part;
      const key = part.slice(0, i).trim();
      const value = part.slice(i + 1).trim();
      const label = key === "tag" ? (ko ? "태그" : "tag") : predicateLabel(key, locale);
      return `${label}: ${value}`;
    });
    return parts.join(", ") + (across ? (ko ? " — 서로 다른 분야" : " — across domains") : "");
  }
  return d + (across ? (ko ? " — 서로 다른 분야" : " — across domains") : "");
}
