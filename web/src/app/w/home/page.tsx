import Link from "next/link";
import { sql, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { getLocale } from "@/lib/i18n-server";
import { recentRecommendations } from "@/lib/services/discover";
import { balanceTiles, starterTiles } from "@/lib/palette";
import { HomeWall } from "@/components/home/HomeWall";
import type { EntityCandidate } from "@/lib/providers/types";

export const dynamic="force-dynamic";
export default async function HomePage() {
  const {workspaceId}=await requireUser();
  const db=await getDb(), e=schema.entities, s=schema.tasteSignals, r=schema.recommendations;
  const [[archive],[feedback],[closed],recent,locale,previous]=await Promise.all([
    db.select({count:sql<number>`count(*)::int`,updated:sql<string>`max(${e.updatedAt})`}).from(e).where(eq(e.workspaceId,workspaceId)),
    db.select({count:sql<number>`count(*)::int`,updated:sql<string>`max(${s.createdAt})`}).from(s).where(sql`${s.workspaceId}=${workspaceId} and ${s.kind} not in ('viewed','revisited')`),
    db.select({count:sql<number>`count(*)::int`}).from(r).where(sql`${r.workspaceId}=${workspaceId} and ${r.status} != 'new'`),
    recentRecommendations(workspaceId,64),getLocale(),
    db.select({title:sql<string>`${r.candidate}->>'title'`}).from(r).where(sql`${r.workspaceId}=${workspaceId} and ${r.status} != 'new'`)
  ]);
  const ko=locale==="ko",version=JSON.stringify([archive,feedback,closed,Math.floor(Date.now()/86400000)]);
  const items=recent.map(row=>({id:row.id,candidate:row.candidate as unknown as EntityCandidate}));
  const terms=new Set(items.flatMap(it=>[...(it.candidate.tags??[]),it.candidate.title].join(" ").toLowerCase().split(/\W+/).filter(t=>t.length>2)));
  const matches=starterTiles.map(tile=>({tile,score:(tile.candidate.tags??[]).join(" ").toLowerCase().split(/\W+/).filter(tag=>terms.has(tag)).length})).filter(row=>row.score>0 && row.tile.candidate.coverUrl).sort((a,b)=>b.score-a.score);
  const opening=items.length ? [...matches.slice(0,1).map(row=>row.tile),...items] : starterTiles;
  return <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-8">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-4"><h1 className="display text-3xl font-semibold">{ko?"팔레트":"Palette"}</h1>
      <div className="flex items-center gap-4"><Link className="chip" href="/w/connect">{ko?"계정 · AI 연결":"Connect accounts & AI"}</Link>
      <Link className="t-small" href="/w/search">{ko?"취향 검색":"Search"} ↗</Link></div></header>
    <HomeWall hiddenTitles={previous.map(row=>row.title.toLowerCase().trim())} initial={balanceTiles(opening,new Set(previous.map(row=>row.title.toLowerCase().trim())))} personal={archive.count>0} workspace={workspaceId} version={version}/>
  </main>;
}
