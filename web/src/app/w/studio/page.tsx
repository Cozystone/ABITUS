import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { getDb, schema } from "@/lib/db/client";
import { eq, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Studio — where taste becomes things. Honest scope: what works today is listed as working; everything else is a
 * labelled plan with no fake buttons.
 */
export default async function StudioPage() {
  const user = await requireUser();
  const db = await getDb();
  const canvases = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, user.workspaceId)).orderBy(desc(schema.canvasDocuments.updatedAt));
  const locale = await getLocale();
  const ko = locale === "ko";
  const tools = [
    ["/w/world?view=board", ko ? "보드" : "Boards"],
    ["/w/world?view=constellation", ko ? "별자리" : "Constellation"],
    ["/w/world?view=insights", ko ? "취향 기록" : "Insights"],
  ];
  return <main className="mx-auto max-w-6xl px-7 py-8" data-testid="studio">
    <h1 className="display mb-6 text-3xl font-semibold">{ko ? "스튜디오" : "Studio"}</h1>
    <div className="grid gap-4 md:grid-cols-3">{tools.map(([url,name],i)=><Link key={url} href={url} className="group relative flex h-48 flex-col justify-end overflow-hidden rounded-xl bg-surface-2 p-5">
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 300 160" fill="none">{i===0?<g stroke="currentColor" opacity=".5"><rect x="88" y="20" width="75" height="60" transform="rotate(-9 88 20)"/><rect x="144" y="47" width="65" height="55" fill="var(--bg)"/></g>:i===1?<g stroke="currentColor" opacity=".65"><path d="m60 75 68-41 54 43 42-42M128 34l13 65"/>{[[60,75],[128,34],[182,77],[224,35],[141,99]].map(([x,y])=><circle key={x} cx={x} cy={y} r="4" fill="currentColor"/>)}</g>:<g stroke="currentColor" opacity=".65">{[38,65,48,80,58,35].map((h,j)=><path key={j} strokeWidth="7" d={`M${87+j*24} 106v-${h}`}/>)}</g>}</svg>
      <span className="relative text-lg font-semibold">{name} ↗</span></Link>)}</div>
    <h2 className="t-h mb-2 mt-9">{ko?"내 보드":"My boards"}</h2>{canvases.map(c=><Link key={c.id} className="flex justify-between border-b border-line py-4" href={`/w/world?view=board&canvas=${c.id}`}>{c.name}<span className="t-small text-ink-3">{c.updatedAt.toLocaleDateString(locale)}</span></Link>)}
    <nav className="mt-7 flex gap-5 text-sm"><Link href="/w/import">가져오기</Link><Link href="/w/connect">계정 연결</Link><a href="/api/export">내보내기</a></nav>
  </main>;
}
