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
export function paletteCategory(c: EntityCandidate) {
  if (c.provider === "openlibrary" || c.externalIds?.openlibrary) return "book";
  if (["person","artist"].includes(c.kind))return "person";
  if(c.kind==="place")return "place";
  if(c.attributes.isQuote)return "quote";
  if (["music","album"].includes(c.kind)) return "music";
  if (["artwork","image"].includes(c.kind)) return "image";
  if (["text","note","url"].includes(c.kind)) return "writing";
  if (c.kind === "film" || c.kind === "video") return c.kind;
  return "other";
}

// Keep the provider's relevance order within each medium.
export function balanceTiles(items: Tile[], hidden: Set<string> = new Set()) {
  const buckets = new Map<string, Tile[]>();
  const seen = new Set(hidden);
  for (const tile of items) {
    const key = tile.candidate.title.toLowerCase().trim();
    if (seen.has(key)) continue;
    const c=tile.candidate;
    if (c.provider==="commons") {
      const w=Number(c.attributes.width),h=Number(c.attributes.height);
      if (!h || w<800 || h<500 || w/h>2.8 || h/w>2.8 || !c.subtitle) continue;
      if (/diagram|screenshot|sheet music|sheet of|logo|map of|coat of arms|악보|도표/i.test(c.title)) continue;
    }
    seen.add(key);
    const category = paletteCategory(tile.candidate);
    if (!buckets.has(category)) buckets.set(category, []);
    buckets.get(category)!.push(tile);
  }
  const out: Tile[] = [];
  for (let i = 0; out.length < seen.size - hidden.size; i++) {
    for (const bucket of buckets.values()) if (bucket[i]) out.push(bucket[i]);
  }
  return out;
}
export function freshOpening(items:Tile[],hidden:Set<string>,seed:number,affinity:(work:EntityCandidate)=>number=()=>0){
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const pool=items.map((tile,i)=>({tile,rank:i/Math.max(1,items.length)*0.4+random()-affinity(tile.candidate)-(tile.candidate.coverUrl?0.8:0)})).sort((a,b)=>a.rank-b.rank).map(r=>r.tile);
  const mixed=balanceTiles(pool,hidden);
  let people=0;
  return mixed.filter(t=>paletteCategory(t.candidate)!=="person" || ++people<=2).slice(0,72);
}
export const openingBooks:Tile[]=[
  ["9780141439518","Pride and Prejudice","Jane Austen"],
  ["9780141439471","Frankenstein","Mary Shelley"],
].map(([isbn,title,author])=>catalogTile({kind:"text",title,subtitle:author,attributes:{isBook:true,author},provider:"openlibrary",
  providerUrl:"https://openlibrary.org/isbn/"+isbn,coverUrl:"https://covers.openlibrary.org/b/isbn/"+isbn+"-M.jpg?default=false",externalIds:{isbn},tags:["literature"],confidence:1}));
