import type { Tile } from "./palette";

const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
type Group={source:string;tile:Tile};
export function rankCatalog(results:Record<string,Tile[]>,query:string,canonical:string,visual:boolean,previous:Tile[]=[], diversifyArtwork=true,affinity:(tile:Tile)=>number=()=>0){
  const names=new Set([norm(query),norm(canonical)]);
  const identity=(t:Tile)=>{
    const c=t.candidate,title=norm(c.title);
    if(["person","artist"].includes(c.kind) && names.has(title))return "subject";
    return c.kind+":"+title+(["music","album","film"].includes(c.kind)?":"+norm(c.subtitle??""):"");
  };
  function score({source,tile:{candidate:c}}:Group){
    return (source==="context" && visual?6:0)+(names.has(norm(c.title))?3:0)+(c.coverUrl?2:0)+c.confidence;
  }
  const unique=new Map<string,Group>();
  for(const source of Object.keys(results).sort())for(const tile of results[source]){
    const key=identity(tile),entry={source,tile},old=unique.get(key);
    if(!old || score(entry)>score(old))unique.set(key,entry);
  }
  const displayedCovers=new Set<string>();
  const placed:Tile[]=[],counts=new Map<string,number>();
  function add(key:string,g:Group){
    unique.delete(key);
    const cover=g.tile.candidate.coverUrl?.split("?")[0];
    if(diversifyArtwork && cover && displayedCovers.has(cover))return;
    if(cover)displayedCovers.add(cover);
    placed.push(g.tile);counts.set(g.source,(counts.get(g.source)??0)+1);
  }
  for(const t of previous){const key=identity(t),entry=unique.get(key);if(entry)add(key,entry);}
  while(unique.size){
    let best:Group|undefined,id="",high=-Infinity;
    for(const [key,g] of unique){
      const value=score(g)+affinity(g.tile)-(counts.get(g.source)??0)*0.85;
      if(value>high){high=value;best=g;id=key;}
    }
    if(best)add(id,best);
  }
  return placed;
}
