"use client";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { api } from "@/lib/client";
import type { Tile } from "@/lib/palette";
import Link from "next/link";
import { visualIntent } from "@/lib/visual-intent";
import { VisualPanel } from "@/components/gallery/VisualPanel";
import { PaletteTiles } from "@/components/home/HomeWall";

const sources=[["works","작품·사람·장소"],["images","이미지"],["music","음악"],["albums","음반"],["video","영상"],["reading","책·글"],["social","Instagram"]] as const;
export function CatalogResults({query}:{query:string}) {
  const preset=visualIntent(query);
  const [facets,setFacets]=useState(preset);
  const {openCapture}=useShell();
  const [canonical,setCanonical]=useState(query);
  const [results,setResults]=useState<Record<string,Tile[]>>({});
  const [failures,setFailures]=useState<string[]>([]);
  const [filter,setFilter]=useState("all");
  useEffect(()=>{
    const controller=new AbortController();
    for(const [source] of [["context"],...sources]){
      api<{items:Tile[];canonical?:string;facets?:[string,string][]}>("/api/catalog?"+new URLSearchParams({q:query,source}),{signal:controller.signal})
        .then(r=>{if(!controller.signal.aborted){if(r.facets?.length)setFacets(r.facets);if(r.canonical)setCanonical(r.canonical);setResults(prev=>({...prev,[source]:r.items}));}})
        .catch(()=>{if(!controller.signal.aborted)setFailures(prev=>[...prev,source]);});
    }
    return ()=>controller.abort();
  },[query]);
  const groups=sources.filter(([key])=>filter==="all"||key===filter);
  const seen=new Set<string>();
  const prioritize=filter==="all" && preset.length>0;
  const context=results.context??[];
  const ordered=Object.entries(results).filter(([key])=>key!=="context" || (!prioritize && filter==="all"));
  const entries=prioritize ? (!results.context && !failures.includes("context")?[]:[["context",context] as const,...ordered]) : (filter==="images" && context.length?[["images",context] as const,...ordered]:ordered);
  const selected=entries.filter(([key])=>filter==="all"||key===filter);
  const normalize=(v:string)=>v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
  const aliases=[normalize(query),normalize(canonical)];
  const musicProfile=results.music?.find(it=>it.candidate.kind==="artist" && aliases.includes(normalize(it.candidate.title)));
  const items=selected.flatMap(([source,tiles])=>filter==="all" && source==="music"?tiles.slice(0,4):tiles).flatMap(it=>{
    const c=it.candidate;
    if(["person","artist"].includes(c.kind) && aliases.includes(normalize(c.title)) && musicProfile)it=musicProfile;
    const key=it.candidate.kind+":"+normalize(it.candidate.title);
    if(seen.has(key))return [];seen.add(key);return [it];
  });
  const waiting=(prioritize && !results.context && !failures.includes("context")) || groups.some(([s])=>!results[s]&&!failures.includes(s));
  return <section className="mt-7"><div className="mb-4 flex flex-wrap gap-2">
    {([["all","전체"],...sources] as const).map(([id,label])=><button key={id} aria-pressed={id===filter} className="chip" onClick={()=>setFilter(id)}>{label}</button>)}</div>
    {facets.length>0 && <nav aria-label="연관 스타일" className="mb-5 flex flex-wrap gap-2">{facets.map(([label,term])=><Link className="chip bg-surface-2" href={"/w/search?q="+encodeURIComponent(term)} key={term}>{label} ↗</Link>)}</nav>}
    <PaletteTiles items={items} onPick={async item=>{await api("/api/pick",{method:"POST",json:{candidate:item.candidate}});}}/>
    {!items.length && <VisualPanel seed={query}/> }
    <p role="status" className="t-small py-2 text-ink-3">{waiting?"검색 중…":items.length?"":failures.length?"일부 출처에 연결할 수 없어요.":"검색 결과가 없어요."}</p>
    {!waiting && !items.length && <button className="chip" onClick={()=>openCapture(query)}>이름으로 담기</button>}
  </section>;
}

