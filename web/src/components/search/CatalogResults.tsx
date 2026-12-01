"use client";
import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/ShellContext";
import { api } from "@/lib/client";
import type { Tile } from "@/lib/palette";
import Link from "next/link";
import {preferences,tasteScore} from "@/lib/taste-lens";
import { rankCatalog } from "@/lib/catalog-rank";
import { visualIntent } from "@/lib/visual-intent";
import { VisualPanel } from "@/components/gallery/VisualPanel";
import { PaletteTiles } from "@/components/home/HomeWall";

const sources=[["works","작품·사람·장소"],["images","이미지"],["music","음악"],["albums","음반"],["video","영상"],["reading","책·글"],["social","Instagram"]] as const;
export function CatalogResults({query}:{query:string}) {
  const preset=visualIntent(query);
  const [facets,setFacets]=useState(preset);
  const {openCapture,workspaceId}=useShell();
  const [canonical,setCanonical]=useState(query);
  const [results,setResults]=useState<Record<string,Tile[]>>({});
  const [failures,setFailures]=useState<string[]>([]);
  const [filter,setFilter]=useState("all");
  useEffect(()=>{
    const controller=new AbortController();
    for(const [source] of [["context"],["photos"],...sources]){
      api<{items:Tile[];canonical?:string;facets?:[string,string][]}>("/api/catalog?"+new URLSearchParams({q:query,source}),{signal:controller.signal})
        .then(r=>{if(!controller.signal.aborted){if(r.facets?.length)setFacets(r.facets);if(r.canonical)setCanonical(r.canonical);setResults(prev=>({...prev,[source]:r.items}));}})
        .catch(()=>{if(!controller.signal.aborted)setFailures(prev=>[...prev,source]);});
    }
    return ()=>controller.abort();
  },[query]);
  const groups=sources.filter(([key])=>filter==="all"||key===filter);
  const [wall,setWall]=useState<Tile[]>([]);
  const [windowOpen,setWindowOpen]=useState(false);
  useEffect(()=>{
    if(!Object.keys(results).length || windowOpen)return;
    const timer=setTimeout(()=>setWindowOpen(true),450);
    return ()=>clearTimeout(timer);
  },[Boolean(Object.keys(results).length),windowOpen]);
  useEffect(()=>{
    if(!windowOpen || (preset.length && !results.context && !failures.includes("context")))return;
    const outstanding=!("photos" in results) && !failures.includes("photos") || sources.some(([s])=>!(s in results) && !failures.includes(s)) || !("context" in results) && !failures.includes("context");
    const pref=preferences(workspaceId);
    const batch=outstanding?Object.fromEntries(Object.entries(results).map(([key,tiles])=>[key,key==="context"?tiles:tiles.slice(0,3)])):results;
    setWall(previous=>rankCatalog(batch,query,canonical,Boolean(results.context?.length),previous,true,t=>tasteScore(t,pref)));
  },[results,query,canonical,windowOpen,failures,preset.length,workspaceId]);
  const items=filter==="all"?wall:rankCatalog(filter==="images"?{images:results.images??[],photos:results.photos??[],context:results.context??[]}:{[filter]:results[filter]??[]},query,canonical,false,[],false);
  const waiting=groups.some(([s])=>!results[s]&&!failures.includes(s)) || (filter==="all" && (!windowOpen && Object.keys(results).length>0 || !results.context && !failures.includes("context")));
  return <section className="mt-7"><div className="mb-4 flex flex-wrap gap-2">
    {([["all","전체"],...sources] as const).map(([id,label])=><button key={id} aria-pressed={id===filter} className="chip" onClick={()=>setFilter(id)}>{label}</button>)}</div>
    {facets.length>0 && <nav aria-label="연관 스타일" className="mb-5 flex flex-wrap gap-2">{facets.map(([label,term])=><Link className="chip bg-surface-2" href={"/w/search?q="+encodeURIComponent(term)} key={term}>{label} ↗</Link>)}</nav>}
    <PaletteTiles items={items} onPick={async item=>{await api("/api/pick",{method:"POST",json:{candidate:item.candidate}});}}/>
    {!items.length && <VisualPanel seed={query}/> }
    <p role="status" className="t-small py-2 text-ink-3">{waiting?"검색 중…":items.length?"":failures.length?"일부 출처에 연결할 수 없어요.":"검색 결과가 없어요."}</p>
    {!waiting && !items.length && <button className="chip" onClick={()=>openCapture(query)}>이름으로 담기</button>}
  </section>;
}

