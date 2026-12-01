import Link from "next/link";
import { sql, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { getLocale } from "@/lib/i18n-server";
import { recentRecommendations } from "@/lib/services/discover";
import { starterTiles } from "@/lib/palette";
import { HomeWall } from "@/components/home/HomeWall";
import type { EntityCandidate } from "@/lib/providers/types";

export const dynamic="force-dynamic";
export default async function HomePage() {
  const {workspaceId}=await requireUser();
  const db=await getDb(), e=schema.entities, s=schema.tasteSignals, r=schema.recommendations;
  const [[archive],[feedback],[closed],recent,locale]=await Promise.all([
    db.select({count:sql<number>`count(*)::int`,updated:sql<string>`max(${e.updatedAt})`}).from(e).where(eq(e.workspaceId,workspaceId)),
    db.select({count:sql<number>`count(*)::int`,updated:sql<string>`max(${s.createdAt})`}).from(s).where(sql`${s.workspaceId}=${workspaceId} and ${s.kind} not in ('viewed','revisited')`),
    db.select({count:sql<number>`count(*)::int`}).from(r).where(sql`${r.workspaceId}=${workspaceId} and ${r.status} != 'new'`),
    recentRecommendations(workspaceId,64),getLocale()
  ]);
  const ko=locale==="ko",version=JSON.stringify([archive,feedback,closed]);
  const items=recent.map(row=>({id:row.id,candidate:row.candidate as unknown as EntityCandidate}));
  return <main className="mx-auto max-w-[1600px] px-4 py-6 md:px-8">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-4"><h1 className="display text-3xl font-semibold">{ko?"팔레트":"Palette"}</h1>
      <div className="flex items-center gap-4">{!archive.count && <Link className="chip" href="/w/connect#ai-tokens">ChatGPT · Claude 연결</Link>}
      <Link className="t-small" href="/w/search">{ko?"취향 검색":"Search"} ↗</Link></div></header>
    <HomeWall initial={items.length?items:starterTiles} personal={archive.count>0} workspace={workspaceId} version={version}/>
  </main>;
}
