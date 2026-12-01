import { fetchJson, type EntityCandidate } from "@/lib/providers/types";
import {openversePhotos} from "@/lib/providers/openverse";
import { withUser, ApiError } from "@/lib/api";
import { searchCommons, searchArtic, searchOpenLibrary, searchWikipedia } from "@/lib/providers/open";
import { searchMusic } from "@/lib/providers/musicbrainz";
import { searchFilms } from "@/lib/providers/tmdb";
import { searchYouTube } from "@/lib/providers/youtube-search";
import { balanceTiles, catalogTile, paletteCategory } from "@/lib/palette";
import { getDb,schema } from "@/lib/db/client";
import { eq,and,ne } from "drizzle-orm";
import { loadWorld } from "@/lib/engine";
import { KIND_WORDS } from "@/lib/services/home";

async function poetryExcerpt(): Promise<EntityCandidate[]> {
  const poems=await fetchJson<{title:string;author:string;lines:string[]}[]>("https://poetrydb.org/random/1/title,author,lines",{},1200,0);
  if(!Array.isArray(poems))return [];
  return poems.flatMap(p=>{
    const title=p.lines?.slice(0,2).join(" ").trim();
    if(!title || title.length>160 || !p.title || !p.author)return [];
    const url="https://poetrydb.org/title/"+encodeURIComponent(p.title)+"/lines";
    return [{kind:"text" as const,title,subtitle:p.author+" · "+p.title,provider:"poetrydb",providerUrl:url,
      attributes:{author:p.author,work:p.title,isQuote:true},externalIds:{poetrydb:p.author+"/"+p.title},tags:["poetry"],confidence:1}];
  });
}

export async function GET(req:Request) {
  return withUser(async user => {
    const params=new URL(req.url).searchParams;
    const page=Number(params.get("page")),seed=Number(params.get("seed"))>>>0,group=params.get("group");
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) throw new ApiError(400,"Invalid page");
    const world = await loadWorld(user.workspaceId);
    const allowed = world.things.filter(t => !world.portrait.declined.has(t.id) && t.entity.privacy !== "excluded_from_ai");
    const tags = new Set(allowed.flatMap(t => [...(t.tags ?? []), ...(t.facets ?? [])].map(v=>v.toLowerCase().trim())));
    const terms = [...world.portrait.facets].filter(([s,w])=>tags.has(s) && w>0 && s.length>1 && !KIND_WORDS.has(s) && !s.startsWith("#"))
      .sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,8).map(([s])=>s);
    if (!terms.length) terms.push(...allowed.slice(0,4).map(t=>t.title));
    if (!terms.length) terms.push("photography","painting","architecture","design");
    const day = Math.floor(Date.now()/86400000);
    const q=terms[(day+seed+page)%terms.length], offset=Math.floor(page/terms.length)*8;
    const scene=["coastal landscape","mountain landscape","street photography","city at dusk","river landscape"][(day+seed+page)%5];
    // Regional context affects one photo source on alternate pages.
    const country = req.headers.get("x-vercel-ip-country")?.toUpperCase();
    const region = country && /^[A-Z]{2}$/.test(country)
      ? new Intl.DisplayNames(["en"], { type:"region", fallback:"none" }).of(country) : undefined;
    const sceneQuery = region && (page+seed)%2===0 ? region+" "+scene : scene;
    const requests=[];
    if(group!=="culture")requests.push(searchCommons(q,8,offset),openversePhotos(sceneQuery,8,1+offset/8),searchArtic(q,8,offset));
    if(group!=="pictures")requests.push(searchOpenLibrary(q,4,offset/2),searchCommons(q+" film poster",4,offset/2),...(offset===0?[searchWikipedia(q,4),searchMusic(q,4),searchFilms(q,3),searchYouTube(user.workspaceId,{q},3)]:[]));
    if(group!=="pictures" && page%3===0)requests.push(poetryExcerpt());
    const results=await Promise.allSettled(requests);
    if (results.every(r=>r.status==="rejected")) throw new ApiError(503,"자료를 불러오지 못했어요.");
    const lists = results.map(r=>r.status==="fulfilled"?r.value:[]);
    const hidden = new Set(world.things.map(t=>t.title.toLowerCase().trim()));
    const db=await getDb();
    const closed=await db.select({c:schema.recommendations.candidate}).from(schema.recommendations).where(and(eq(schema.recommendations.workspaceId,user.workspaceId),ne(schema.recommendations.status,"new")));
    for(const r of closed)hidden.add(String(r.c.title).toLowerCase().trim());
    const items = [];
    for (let i=0;i<8;i++) for (const list of lists) {
      const c=list[i], key=c?.title.toLowerCase().trim();
      if (!c || !key || hidden.has(key)) continue;
      hidden.add(key); items.push(catalogTile(c));
      const sentence=c.attributes.firstSentence;
      if(c.attributes.isBook && typeof sentence==="string" && sentence.length>=12 && sentence.length<=150 && !hidden.has(sentence.trim().toLowerCase())){
        hidden.add(sentence.trim().toLowerCase());
        items.push(catalogTile({...c,title:sentence,subtitle:[c.subtitle,c.title].filter(Boolean).join(" · "),coverUrl:undefined,
          provider:"openlibrary-excerpt",externalIds:{excerpt:String(c.externalIds.openlibrary)},attributes:{isQuote:true,author:c.subtitle,book:c.title}}));
      }
    }
    let people=0;
    return {items:balanceTiles(items).filter(t=>paletteCategory(t.candidate)!=="person" || ++people<=2),hasMore:lists.some(list=>list.length>0) || page < terms.length-1};
  });
}
