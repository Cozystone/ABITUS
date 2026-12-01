import Link from "next/link";
import { sql, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { getLocale } from "@/lib/i18n-server";
import { recentRecommendations } from "@/lib/services/discover";
import { catalogTile, freshOpening, openingBooks, starterTiles } from "@/lib/palette";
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
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  const verse=catalogTile({kind:"text",title:"오늘 밤에도 별이 바람에 스치운다.",subtitle:"윤동주 · 서시",attributes:{author:"윤동주",isQuote:true},provider:"wikisource",providerUrl:"https://ko.wikisource.org/wiki/윤동주의_서시",externalIds:{wikisource:"윤동주의_서시:마지막_행"},tags:["시","밤"],confidence:1});
  const opening=freshOpening([...items,...starterTiles,...openingBooks,verse],new Set(previous.map(row=>row.title.toLowerCase().trim())),seed);
  return <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-8">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-4"><h1 className="text-xl font-semibold">{ko?"팔레트":"Palette"}</h1>
      <div className="flex items-center gap-4"><Link className="chip" href="/w/connect">{ko?"계정 · AI 연결":"Connect accounts & AI"}</Link>
      <Link className="t-small" href="/w/search">{ko?"취향 검색":"Search"} ↗</Link></div></header>
    <HomeWall key={seed} seed={seed} hiddenTitles={previous.map(row=>row.title.toLowerCase().trim())} initial={opening} personal={archive.count>0} workspace={workspaceId} version={version}/>
  </main>;
}
