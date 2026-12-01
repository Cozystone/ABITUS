"use client";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { api } from "@/lib/client";
import type { Tile } from "@/lib/palette";
import { PaletteTiles } from "@/components/home/HomeWall";

const sources=[["works","작품·사람·장소"],["images","이미지"],["music","음악"],["reading","책·글"]] as const;
export function CatalogResults({query}:{query:string}) {
  const {openCapture}=useShell();
  const [results,setResults]=useState<Record<string,Tile[]>>({});
  const [failures,setFailures]=useState<string[]>([]);
  const [filter,setFilter]=useState("all");
  useEffect(()=>{
    const controller=new AbortController();
    for(const [source] of sources){
      api<{items:Tile[]}>("/api/catalog?"+new URLSearchParams({q:query,source}),{signal:controller.signal})
        .then(r=>{if(!controller.signal.aborted)setResults(prev=>({...prev,[source]:r.items}));})
        .catch(()=>{if(!controller.signal.aborted)setFailures(prev=>[...prev,source]);});
    }
    return ()=>controller.abort();
  },[query]);
  const groups=sources.filter(([key])=>filter==="all"||key===filter);
  const seen=new Set<string>();
  const items=groups.flatMap(([s])=>results[s]||[]).filter(it=>{
    if(seen.has(it.id))return false;seen.add(it.id);return true;
  });
  const waiting=groups.some(([s])=>!results[s]&&!failures.includes(s));
  return <section className="mt-7"><div className="mb-4 flex flex-wrap gap-2">
    {([["all","전체"],...sources] as const).map(([id,label])=><button key={id} aria-pressed={id===filter} className="chip" onClick={()=>setFilter(id)}>{label}</button>)}</div>
    <PaletteTiles items={items} onPick={async item=>{await api("/api/pick",{method:"POST",json:{candidate:item.candidate}});}}/>
    <p role="status" className="t-small py-2 text-ink-3">{waiting?"검색 중…":items.length?"":failures.length?"일부 출처에 연결할 수 없어요.":"검색 결과가 없어요."}</p>
    {!waiting && !items.length && <button className="chip" onClick={()=>openCapture(query)}>이름으로 담기</button>}
  </section>;
}
