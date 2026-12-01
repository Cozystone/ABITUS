import type { EntityCandidate } from "@/lib/providers/types";
import { SAMPLE_ENTITIES } from "@/lib/samples";

export type Tile = { id: string; candidate: EntityCandidate };
export const starterTiles: Tile[] = SAMPLE_ENTITIES.map(e => ({
  id:e.id, candidate:{kind:e.kind,title:e.title,subtitle:e.subtitle ?? undefined,year:e.year ?? undefined,
    description:e.description ?? undefined,attributes:e.attributes,externalIds:{abitus_sample:e.id},tags:e.tags,
    coverUrl:e.coverUrl ?? undefined,provider:"abitus-sample",providerUrl:typeof e.attributes.source === "string" ? e.attributes.source : undefined,confidence:1}
}));
export function catalogTile(c: EntityCandidate): Tile {
  const key = c.providerUrl || JSON.stringify(Object.entries(c.externalIds).sort()) + c.title;
  return { id: c.provider + ":" + key, candidate:c };
}
