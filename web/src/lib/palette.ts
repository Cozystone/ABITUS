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
/**
 * Mix media without flattening the person: places go round the media present, but each medium's turn comes as often
 * as the person keeps it, with a floor so pictures and writing still appear for someone who keeps neither.
 * Order inside a medium is kept; repeats and unfit pictures are dropped as in balanceTiles.
 */
export function mixByTaste(items:Tile[],kept:string[],floor=0.5){
  const fit=new Set(balanceTiles(items));
  const buckets=new Map<string,Tile[]>(), rankOf=new Map<Tile,number>();
  items.forEach((tile,i)=>{
    if(!fit.delete(tile))return;
    rankOf.set(tile,i);
    const m=paletteCategory(tile.candidate);
    const list=buckets.get(m);
    if(list)list.push(tile); else buckets.set(m,[tile]);
  });
  const share=new Map<string,number>();
  for(const k of kept)share.set(k,(share.get(k)??0)+1/kept.length);
  const present=Math.max(1,buckets.size);
  const weight=(m:string)=>floor/present+(1-floor)*(share.get(m)??0);
  const credit=new Map<string,number>(), out:Tile[]=[];
  while(buckets.size){
    let total=0;
    for(const m of buckets.keys()){credit.set(m,(credit.get(m)??0)+weight(m));total+=weight(m);}
    let best="",high=-Infinity;
    for(const [m,list] of buckets){
      // with equal credit, the medium whose next work ranks higher goes first
      const v=credit.get(m)!-rankOf.get(list[0])!*1e-6;
      if(v>high){high=v;best=m;}
    }
    credit.set(best,credit.get(best)!-total);
    const list=buckets.get(best)!;
    out.push(list.shift()!);
    if(!list.length)buckets.delete(best);
  }
  return out;
}
/** The home opening from a ranked pool: each visit moves works a few places, never from the bottom to the top. */
export function tasteOpening(ranked:Tile[],hidden:Set<string>,seed:number,kept:string[],freshness=6){
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const pool=ranked.map((tile,i)=>({tile,at:i+random()*freshness+(tile.candidate.coverUrl?0:8)}))
    .sort((a,b)=>a.at-b.at).map(r=>r.tile).filter(t=>!hidden.has(t.candidate.title.toLowerCase().trim()));
  let people=0;
  return mixByTaste(pool,kept).filter(t=>paletteCategory(t.candidate)!=="person" || ++people<=2).slice(0,72);
}
export const openingBooks:Tile[]=[
  ["9780141439518","Pride and Prejudice","Jane Austen"],
  ["9780141439471","Frankenstein","Mary Shelley"],
].map(([isbn,title,author])=>catalogTile({kind:"text",title,subtitle:author,attributes:{isBook:true,author},provider:"openlibrary",
  providerUrl:"https://openlibrary.org/isbn/"+isbn,coverUrl:"https://covers.openlibrary.org/b/isbn/"+isbn+"-M.jpg?default=false",externalIds:{isbn},tags:["literature"],confidence:1}));
