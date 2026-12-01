import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { search } from "@/lib/search";
import { SearchResults } from "@/components/search/SearchResults";
import { CatalogResults } from "@/components/search/CatalogResults";

export const dynamic="force-dynamic";
async function ArchiveHits({id,q,locale}:{id:string;q:string;locale:"ko"|"en"}) {
  const result=await search(id,q,{locale});
  if(!result.direct.length&&!result.associated.length&&!result.context.length)return null;
  return <section className="mt-7"><h2 className="t-h">내 자료</h2><SearchResults result={JSON.parse(JSON.stringify(result))}/></section>;
}
export default async function SearchPage({searchParams}:{searchParams:Promise<{q?:string}>}) {
  const user=await requireUser(), locale=await getLocale(),q=((await searchParams).q||"").trim().slice(0,200);
  return <main className="mx-auto max-w-[1520px] px-6 py-8" data-testid="search-page">
    <form action="/w/search" role="search" className="flex gap-3"><input key={q} name="q" defaultValue={q} maxLength={200} autoFocus aria-label="검색" data-testid="search-input" placeholder="작품, 사람, 장소, 떠오르는 이미지" className="w-full border-b border-line bg-transparent pb-3 text-2xl outline-none"/><button className="btn">검색</button></form>
    {q && <><CatalogResults key={q} query={q}/><Suspense fallback={null}><ArchiveHits id={user.workspaceId} q={q} locale={locale}/></Suspense></>}
  </main>;
}
