import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { CatalogResults } from "@/components/search/CatalogResults";

export const dynamic="force-dynamic";
export default async function SearchPage({searchParams}:{searchParams:Promise<{q?:string}>}) {
  await requireUser();
  const q=((await searchParams).q||"").trim().slice(0,200);
  return <main className="mx-auto max-w-[1520px] px-6 py-8" data-testid="search-page">
    <form action="/w/search" role="search" className="flex gap-3"><input key={q} name="q" defaultValue={q} maxLength={200} autoFocus aria-label="검색" data-testid="search-input" placeholder="작품, 사람, 장소, 떠오르는 이미지" className="w-full border-b border-line bg-transparent pb-2 text-base font-medium outline-none"/><button className="btn">검색</button></form>
    {!q && <nav className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4" aria-label="주제로 찾아보기">{[["건축","barbican"],["재즈","miles"],["사진","lange"],["디자인","olivetti"]].map(([label,image])=><Link key={label} href={"/w/search?q="+encodeURIComponent(label)} className="relative overflow-hidden rounded-xl">
      <img src={"/samples/"+image+".thumb.webp"} alt="" className="aspect-[4/3] w-full object-cover"/><span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 pt-10 text-white">{label}</span>
    </Link>)}</nav>}
    {q && <CatalogResults key={q} query={q}/>}
  </main>;
}
