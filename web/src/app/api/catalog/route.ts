import { withUser, ApiError } from "@/lib/api";
import { searchWikidata, searchFilms } from "@/lib/providers";
import { openPictures, searchOpenLibrary, searchWikipedia } from "@/lib/providers/open";
import { internationalTitle, catalogMusic, archiveVideos } from "@/lib/providers/catalog";
import { searchYouTube } from "@/lib/providers/youtube-search";
import { catalogTile } from "@/lib/palette";
import type { EntityCandidate } from "@/lib/providers/types";

function relevant(c:EntityCandidate, names:string[]) {
  const text=[c.title,c.subtitle,c.description,...(c.tags??[])].join(" ").toLocaleLowerCase();
  return names.some(name=>name.toLocaleLowerCase().split(/\s+/).every(word=>text.includes(word)));
}
async function collect(requests:Promise<EntityCandidate[]>[]) {
  return (await Promise.allSettled(requests)).flatMap(r=>r.status==="fulfilled"?r.value:[]);
}
export async function GET(req:Request) {
  return withUser(async user=>{
    const p=new URL(req.url).searchParams, q=(p.get("q")||"").trim();
    if(!q||q.length>200)throw new ApiError(400,"검색어를 확인하세요.");
    const term=await internationalTitle(q), names=[q,term];
    let rows:EntityCandidate[];
    switch(p.get("source")) {
      case "music": rows=await catalogMusic(term);break;
      case "video": rows=await collect([archiveVideos(term),searchYouTube(user.workspaceId,{q:term},4)]);break;
      case "images": rows=await openPictures(term,5);break;
      case "reading": rows=await collect([searchOpenLibrary(term,6),searchWikipedia(q,6)]);break;
      case "works": rows=await collect([searchWikidata(q,6),searchFilms(term,4)]);break;
      default:throw new ApiError(400,"Unknown collection");
    }
    return {items:rows.filter(c=>relevant(c,names) && !/^\d{1,2}월 \d{1,2}일$/.test(c.title)).map(catalogTile)};
  });
}
