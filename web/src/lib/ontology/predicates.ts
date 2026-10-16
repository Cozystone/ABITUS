/**
 * MOTIVE ontology — predicate vocabulary for the three graph layers.
 * WORLD: verifiable facts (from providers or the user). PERSONAL: user ↔ entity. INTERPRETATION: AI/rules hypotheses.
 */
import type { RelationLayer } from "@/lib/db/schema";

export interface PredicateDef {
  id: string;
  label: string;
  layer: RelationLayer;
  symmetric?: boolean;
  description: string;
}

export const PREDICATES: PredicateDef[] = [
  // WORLD
  { id: "created_by", label: "created by", layer: "world", description: "Work → maker" },
  { id: "directed_by", label: "directed by", layer: "world", description: "Film → director" },
  { id: "written_by", label: "written by", layer: "world", description: "Work → writer" },
  { id: "composed_by", label: "composed by", layer: "world", description: "Work → composer" },
  { id: "performed_by", label: "performed by", layer: "world", description: "Recording → artist" },
  { id: "cast_member", label: "features", layer: "world", description: "Film → actor" },
  { id: "designed_by", label: "designed by", layer: "world", description: "Object/building → designer" },
  { id: "manufactured_by", label: "made by", layer: "world", description: "Object → brand" },
  { id: "appears_on", label: "appears on", layer: "world", description: "Track → album" },
  { id: "has_genre", label: "genre", layer: "world", description: "Work → genre" },
  { id: "movement", label: "movement", layer: "world", description: "Work/person → cultural movement" },
  { id: "architectural_style", label: "style", layer: "world", description: "Building → style" },
  { id: "made_of", label: "made of", layer: "world", description: "Object → material" },
  { id: "country_of_origin", label: "from", layer: "world", description: "Work → country" },
  { id: "country", label: "country", layer: "world", description: "Place/person → country" },
  { id: "located_in", label: "located in", layer: "world", description: "Place → place" },
  { id: "location", label: "location", layer: "world", description: "Artwork/event → place" },
  { id: "occupation", label: "occupation", layer: "world", description: "Person → occupation" },
  { id: "influenced_by", label: "influenced by", layer: "world", description: "Person/work → influence" },
  { id: "inspired_by", label: "inspired by", layer: "world", description: "Work → inspiration" },
  { id: "based_on", label: "based on", layer: "world", description: "Work → source work" },
  { id: "main_subject", label: "about", layer: "world", description: "Work → subject" },
  { id: "instance_of", label: "is a", layer: "world", description: "Entity → class" },
  { id: "same_era", label: "same era", layer: "world", symmetric: true, description: "Within the same decade" },
  { id: "part_of", label: "part of", layer: "world", description: "Entity → collection/whole" },
  { id: "related_to", label: "related to", layer: "world", symmetric: true, description: "User-declared factual link" },
  // PERSONAL
  { id: "likes", label: "likes", layer: "personal", description: "User → entity" },
  { id: "dislikes", label: "dislikes", layer: "personal", description: "User → entity" },
  { id: "remembers", label: "remembers", layer: "personal", description: "User → place/experience" },
  { id: "interested_in", label: "interested in", layer: "personal", description: "User → topic/person" },
  { id: "experienced", label: "experienced", layer: "personal", description: "User → activity" },
  { id: "placed_near", label: "placed near", layer: "personal", symmetric: true, description: "User arranged these together on a canvas" },
  { id: "grouped_with", label: "grouped with", layer: "personal", symmetric: true, description: "User grouped these" },
  { id: "connected", label: "connected", layer: "personal", symmetric: true, description: "User drew a connector" },
  // INTERPRETATION
  { id: "shares_quality", label: "shares a quality with", layer: "interpretation", symmetric: true, description: "Hypothesised shared sensibility" },
  { id: "echoes", label: "echoes", layer: "interpretation", symmetric: true, description: "Atmospheric/structural resonance" },
  { id: "contrasts", label: "contrasts with", layer: "interpretation", symmetric: true, description: "Meaningful opposition" },
  { id: "shared_maker", label: "shares a maker with", layer: "interpretation", symmetric: true, description: "Derived from world facts" },
  { id: "shared_attribute", label: "shares an attribute with", layer: "interpretation", symmetric: true, description: "Derived from world facts" },
  { id: "semantically_similar", label: "reads similarly to", layer: "interpretation", symmetric: true, description: "Embedding similarity (model recorded in evidence)" },
];

export const PREDICATE_BY_ID = new Map(PREDICATES.map((p) => [p.id, p]));

export function predicateLabel(id: string): string {
  return PREDICATE_BY_ID.get(id)?.label ?? id.replace(/_/g, " ");
}
