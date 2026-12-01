import {openversePhotos} from "@/lib/providers/openverse";
import { withUser, ApiError } from "@/lib/api";
import {getLocale} from "@/lib/i18n-server";
import {searchScreen} from "@/lib/providers/tmdb";
import { searchWikidata } from "@/lib/providers";
import { listEntities } from "@/lib/services/workspace";
import { linkedPosts, articlePhotos } from "@/lib/providers/article-photos";
import { searchScenes } from "@/lib/search-scenes";
import { searchCommons, openPictures, searchOpenLibrary, searchWikipedia } from "@/lib/providers/open";
import { artistAlbums, internationalTitle, catalogMusic, archiveVideos } from "@/lib/providers/catalog";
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
    if(p.get("source")==="context"){
      const facets=await searchScenes(q);
      if(!facets.length)return {facets,items:[]};
      const [picks,groups]=await Promise.all([listEntities(user.workspaceId,{picksOnly:true,limit:40}),Promise.all(facets.map(async ([label,term])=>{
        const rows=await searchCommons(term,6).catch(()=>[]);
        return rows.filter(c=>c.coverUrl && !/logo|map of|diagram/i.test(c.title)).map(c=>catalogTile({...c,tags:[term,...(c.tags??[])],attributes:{...c.attributes,facet:label}}));
      }))]);
      const vocabulary=new Set(picks.filter(p=>p.privacy!=="excluded_from_ai").flatMap(p=>[p.title,...p.tags].join(" ").toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter(w=>w.length>2));
      const affinity=(group:typeof groups[number])=>[...new Set((group[0]?.candidate.tags??[]).join(" ").toLowerCase().split(/\s+/))].filter(word=>vocabulary.has(word)).length;
      for(const group of groups){
        const weight=(tile:typeof group[number])=>{
          const words=new Set(tile.candidate.title.toLowerCase().split(/[^\p{L}\p{N}]+/u));
          const sceneWords=(tile.candidate.tags?.[0]??"").toLowerCase().split(/\s+/);
          const overlap=sceneWords.filter(w=>w.length>2 && words.has(w)).length;
          return overlap+[...words].filter(w=>vocabulary.has(w)).length;
        };
        group.sort((a,b)=>weight(b)-weight(a));
      }
      groups.sort((a,b)=>affinity(b)-affinity(a));
      return {facets,items:Array.from({length:6},(_,i)=>groups.flatMap(g=>g[i]?[g[i]]:[])).flat()};
    }
    const term=await internationalTitle(q), names=[q,term];
    if(p.get("source")==="social"){
      const [hits,posts]=await Promise.all([listEntities(user.workspaceId,{q,limit:80}),collect([linkedPosts(q),...(q!==term?[linkedPosts(term)]:[])])]);
      return {items:[...posts.map(catalogTile),...hits.flatMap(e=>{
        const url=[e.attributes.url,e.attributes.source,e.externalIds.url].find(v=>typeof v==="string" && /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel)\/[\w-]+/i.test(v));
        if(typeof url!=="string")return [];
        return [catalogTile({kind:"url",title:e.title,coverUrl:e.coverUrl??undefined,provider:"instagram",providerUrl:url,attributes:{},externalIds:{url},confidence:1})];
      })]};
    }
    let rows:EntityCandidate[];
    switch(p.get("source")) {
      case "albums":rows=await artistAlbums(term);break;
      case "music": rows=await catalogMusic(term);break;
      case "video": rows=await collect([archiveVideos(term),searchYouTube(user.workspaceId,{q:term},4)]);break;
      case "photos":rows=await openversePhotos(term);break;
      case "images": rows=await collect([articlePhotos(q),...(q!==term?[articlePhotos(term)]:[]),openPictures(term,5)]);break;
      case "reading": rows=await collect([searchOpenLibrary(term,6),searchWikipedia(q,6)]);break;
      case "works": rows=await collect([searchWikidata(q,6),searchScreen(q,await getLocale())]);break;
      default:throw new ApiError(400,"Unknown collection");
    }
    return {canonical:term,items:rows.filter(c=>relevant(c,names) && !/^\d{1,2}월 \d{1,2}일$/.test(c.title)).map(catalogTile)};
  });
}
