import { rankForTaste } from "@/lib/engine/taste-rank";
import { tasteOf } from "@/lib/services/taste-voters";
import { recommendationContext } from "@/lib/services/recommendation-context";
import Link from "next/link";
import { sql, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { getLocale } from "@/lib/i18n-server";
import { recentRecommendations } from "@/lib/services/discover";
import { openingBooks, starterTiles, tasteOpening } from "@/lib/palette";
import { HomeWall } from "@/components/home/HomeWall";
import type { EntityCandidate } from "@/lib/providers/types";

export const dynamic="force-dynamic";
export default async function HomePage() {
  const {workspaceId}=await requireUser();
  const db=await getDb(), e=schema.entities, s=schema.tasteSignals, r=schema.recommendations;
  const [[archive],[feedback],[closed],recent,locale,context,previous,taste]=await Promise.all([

    db.select({count:sql<number>`count(*)::int`,updated:sql<string>`max(${e.updatedAt})`}).from(e).where(eq(e.workspaceId,workspaceId)),
    db.select({count:sql<number>`count(*)::int`,updated:sql<string>`max(${s.createdAt})`}).from(s).where(sql`${s.workspaceId}=${workspaceId} and ${s.kind} not in ('viewed','revisited')`),
    db.select({count:sql<number>`count(*)::int`}).from(r).where(sql`${r.workspaceId}=${workspaceId} and ${r.status} != 'new'`),
    recentRecommendations(workspaceId,128),getLocale(),recommendationContext(workspaceId),
    db.select({title:sql<string>`${r.candidate}->>'title'`}).from(r).where(sql`${r.workspaceId}=${workspaceId} and ${r.status} != 'new'`),
    tasteOf(workspaceId)
  ]);
  const ko=locale==="ko",version=JSON.stringify([archive,feedback,closed,Math.floor(Date.now()/86400000)]);
  const items=recent.map(row=>({id:row.id,candidate:row.candidate as unknown as EntityCandidate}));
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  const pool=[...items.filter(t=>!t.candidate.attributes.isQuote),...starterTiles.filter(t=>t.candidate.coverUrl && !t.candidate.attributes.isQuote),...openingBooks];
  const hidden=new Set([...previous,...context.picks].map(row=>row.title.toLowerCase().trim()));
  // ranked by everything the person kept, with a bounded unseen side (docs/ENGINE.md); each visit moves works a few places
  const byKey=new Map(pool.map(t=>[t.id,t]));
  const ranked=rankForTaste(taste.voters,pool.map(t=>({...t.candidate,id:t.id})),{declined:taste.declined,seed,places:48,unseen:0.15});
  const opening=tasteOpening(ranked.map(c=>byKey.get(c.id)!),hidden,seed,taste.kept);
  return <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-8">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-4"><h1 className="text-xl font-semibold">{ko?"팔레트":"Palette"}</h1>
      <div className="flex items-center gap-4"><Link className="chip" href="/w/connect">{ko?"계정 · AI 연결":"Connect accounts & AI"}</Link>
      <Link className="t-small" href="/w/search">{ko?"취향 검색":"Search"} ↗</Link></div></header>
    <HomeWall key={seed} seed={seed} hiddenTitles={previous.map(row=>row.title.toLowerCase().trim())} initial={opening} personal={archive.count>0} workspace={workspaceId} version={version}/>
  </main>;
}
