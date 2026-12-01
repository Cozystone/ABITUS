import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { starterTiles } from "@/lib/palette";
import { getDb,schema } from "@/lib/db/client";
import { eq, and, ne } from "drizzle-orm";
import { DiscoverPanel } from "@/components/DiscoverPanel";
import { recentRecommendations } from "@/lib/services/discover";
import type { EntityCandidate } from "@/lib/providers/types";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const user = await requireUser();
  const recent = (await recentRecommendations(user.workspaceId, 18)).map((r) => ({ id: r.id, candidate: r.candidate as unknown as EntityCandidate }));
  const db=await getDb();
  const [own,closed]=await Promise.all([db.select({title:schema.entities.title}).from(schema.entities).where(eq(schema.entities.workspaceId,user.workspaceId)),db.select({c:schema.recommendations.candidate}).from(schema.recommendations).where(and(eq(schema.recommendations.workspaceId,user.workspaceId),ne(schema.recommendations.status,"new")))]);
  const hide=new Set([...own.map(e=>e.title),...closed.map(r=>String(r.c.title))].map(t=>t.toLowerCase().trim()));
  const deck=[...recent,...starterTiles].filter(it=>{const k=it.candidate.title.toLowerCase().trim();if(hide.has(k))return false;hide.add(k);return true;});
  const ko = (await getLocale()) === "ko";
  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 md:px-8" data-testid="discover">
      <h1 className="t-display">{ko ? "발견하기" : "Discover"}</h1>
      <div className="mt-5">
        <DiscoverPanel personal={own.length>0} initialItems={deck} />
      </div>
    </div>
  );
}
