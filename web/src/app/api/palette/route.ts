import {openversePhotos} from "@/lib/providers/openverse";
import { withUser, ApiError } from "@/lib/api";
import { searchCommons, searchArtic, searchOpenLibrary, searchWikipedia } from "@/lib/providers/open";
import { searchMusic } from "@/lib/providers/musicbrainz";
import { searchFilms } from "@/lib/providers/tmdb";
import { searchYouTube } from "@/lib/providers/youtube-search";
import { balanceTiles, catalogTile } from "@/lib/palette";
import { getDb,schema } from "@/lib/db/client";
import { eq,and,ne } from "drizzle-orm";
import { loadWorld } from "@/lib/engine";
import { KIND_WORDS } from "@/lib/services/home";

export async function GET(req:Request) {
  return withUser(async user => {
    const page = Number(new URL(req.url).searchParams.get("page"));
    if (!Number.isSafeInteger(page) || page < 0 || page > 10000) throw new ApiError(400,"Invalid page");
    const world = await loadWorld(user.workspaceId);
    const allowed = world.things.filter(t => !world.portrait.declined.has(t.id) && t.entity.privacy !== "excluded_from_ai");
    const tags = new Set(allowed.flatMap(t => [...(t.tags ?? []), ...(t.facets ?? [])].map(v=>v.toLowerCase().trim())));
    const terms = [...world.portrait.facets].filter(([s,w])=>tags.has(s) && w>0 && s.length>1 && !KIND_WORDS.has(s) && !s.startsWith("#"))
      .sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,8).map(([s])=>s);
    if (!terms.length) terms.push(...allowed.slice(0,4).map(t=>t.title));
    if (!terms.length) terms.push("photography","painting","architecture","design");
    const day = Math.floor(Date.now()/86400000);
    const q = terms[(day + page) % terms.length], offset = Math.floor(page/terms.length)*8;
    const results = await Promise.allSettled([searchCommons(q,8,offset),openversePhotos(q,8,1+offset/8),searchArtic(q,8,offset),searchOpenLibrary(q,4,offset/2), ...(offset === 0 ? [searchWikipedia(q,4), searchMusic(q,4), searchFilms(q,3), searchYouTube(user.workspaceId,{q},3)] : [])]);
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
    }
    return {items:balanceTiles(items),hasMore:lists.some(list=>list.length>0) || page < terms.length-1};
  });
}
