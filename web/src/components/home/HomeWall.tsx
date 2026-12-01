"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/shell/ShellContext";
import { api } from "@/lib/client";
import { medium } from "@/lib/engine/medium-affinity";
import type { Tile } from "@/lib/palette";

export function PaletteTiles({items, onPick}: { items:Tile[]; onPick:(item:Tile)=>Promise<void> }) {
  const {locale,kind}=useT();
  const [pending,setPending]=useState<Set<string>>(new Set());
  const [saved,setSaved]=useState<Set<string>>(new Set());
  const [broken,setBroken]=useState<Set<string>>(new Set());
  const [error,setError]=useState("");
  async function pick(item:Tile) {
    setPending(prev=>new Set(prev).add(item.id));
    try { await onPick(item); setSaved(prev=>new Set(prev).add(item.id)); }
    catch { setError(locale==="ko"?"담지 못했어요.":"Could not save."); }
    finally { setPending(prev=>{const next=new Set(prev);next.delete(item.id);return next;}); }
  }
  return <><div className="columns-2 gap-3 md:columns-3 xl:columns-4 2xl:columns-5">
    {items.map(item=>{
      const c=item.candidate, type=medium(c.kind), image=!!c.coverUrl && !broken.has(item.id);
      const source=c.providerUrl && /^https?:\/\//.test(c.providerUrl)?c.providerUrl:undefined;
      return <article key={item.id} className="group relative mb-3 inline-block w-full break-inside-avoid overflow-hidden rounded-xl bg-surface-2 align-top">
        <a href={source} target="_blank" rel="noreferrer" title={c.title} className="block">
        {image ? <img src={c.coverUrl} alt={c.title} loading="lazy" decoding="async" referrerPolicy="no-referrer"
          width={Number(c.attributes.width)||undefined} height={Number(c.attributes.height)||undefined}
          onError={()=>setBroken(prev=>new Set(prev).add(item.id))} className="block h-auto w-full" /> :
          <div className="px-5 pb-6 pt-12"><p className="serif line-clamp-5 text-xl leading-snug">{type==="reading"?c.description || c.title:c.title}</p></div>}
        </a>
        {type!=="visual" && <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-bg/95 px-2 py-1 text-xs">{type==="reading"?(locale==="ko"?"읽기":"Read"):c.kind==="video"?"▶":kind(c.kind)}</span>}
        {image && <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-7 text-white opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"><strong className="block truncate text-sm">{c.title}</strong><small className="block truncate">{String(c.attributes.credit || c.subtitle || c.provider)}</small></p>}
        <button className="absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-bg/95 text-lg shadow-sm md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 disabled:opacity-100" disabled={saved.has(item.id)||pending.has(item.id)} aria-label={(locale==="ko"?"픽하기 · ":"Pick · ")+c.title} onClick={()=>pick(item)}>{saved.has(item.id)?"✓":pending.has(item.id)?"…":"+"}</button>
      </article>;
    })}
  </div>{error && <p role="alert">{error}</p>}</>;
}

export function HomeWall({initial,version,workspace,personal}:{initial:Tile[];version:string;workspace:string;personal:boolean}) {
  const [first,setFirst]=useState(initial);
  const [batches,setBatches]=useState<Tile[][]>([]);
  const [more,setMore]=useState(true);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const cursor=useRef(0), lock=useRef(false), sentinel=useRef<HTMLDivElement>(null);
  const ranked=useRef<Promise<{items:Tile[]}>|null>(null);
  const touched=useRef(false);
  const seen=useRef(new Set<string>());
  const cacheKey="abitus.home.v3."+workspace;
  useEffect(()=>{
    if(!personal)return;
    let live=true;
    let share=0.2;
    try {
      const v=localStorage.getItem("abitus.unseen");
      if(v!==null && Number.isFinite(Number(v)))share=Math.max(0,Math.min(40,Number(v)))/100;
      const saved=JSON.parse(localStorage.getItem(cacheKey)||"null");
      if(saved?.version===version && saved.share===share && Array.isArray(saved.ids)){
        const index=new Map(initial.map(it=>[it.id,it]));
        const matches=saved.ids.map((id:string)=>index.get(id)).filter(Boolean);
        if(matches.length && matches.length===saved.ids.length){setFirst(matches);return;}
      }
    }catch{}
    ranked.current??=api("/api/discover",{method:"POST",json:{surface:"home",unseenShare:share}});
    ranked.current.then(r=>{
      if(!live || !r.items.length || touched.current)return;
      const viable=r.items.filter(it=>it.candidate.coverUrl || medium(it.candidate.kind)==="reading");
      const visual=viable.filter(it=>medium(it.candidate.kind)==="visual"),other=viable.filter(it=>medium(it.candidate.kind)!=="visual");
      const combined:Tile[]=[];
      while(visual.length||other.length)combined.push(...visual.splice(0,2),...other.splice(0,1));
      if(!combined.length)return;
      setFirst(combined);
      try{localStorage.setItem(cacheKey,JSON.stringify({version,share,ids:combined.map(it=>it.id)}));}catch{}
    }).catch(()=>{});
    return ()=>{live=false;};
  },[initial,personal,cacheKey,version]);
  async function next() {
    if(lock.current || !more)return;
    lock.current=true;setLoading(true);setError("");
    try {
      const r=await api<{items:Tile[];hasMore:boolean}>("/api/palette?page="+cursor.current);
      cursor.current++;
      const fresh=r.items.filter(it=>{
        const title=it.candidate.title.toLowerCase().trim();
        if(seen.current.has(title) || first.some(x=>x.candidate.title.toLowerCase().trim()===title))return false;
        seen.current.add(title);return true;
      });
      if(fresh.length)setBatches(prev=>[...prev,fresh]);
      setMore(r.hasMore);
    } catch {setError("불러오지 못했어요.");} finally {lock.current=false;setLoading(false);}
  }
  const load=useRef(next);
  useEffect(()=>{load.current=next;});
  useEffect(()=>{
    if(!more || error || loading || !sentinel.current)return;
    const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void load.current();},{rootMargin:"350px"});
    obs.observe(sentinel.current);return ()=>obs.disconnect();
  },[more,error,loading]);
  async function pick(item:Tile) {
    touched.current=true;
    if(item.id.startsWith("rec_"))await api("/api/discover?action=respond",{method:"POST",json:{id:item.id,action:"save"}});
    else await api("/api/pick",{method:"POST",json:{candidate:item.candidate}});
  }
  return <section aria-label="취향 팔레트"><PaletteTiles items={first} onPick={pick}/>
    {batches.map((items,i)=><PaletteTiles key={i} items={items.filter(it=>!first.some(x=>x.candidate.title===it.candidate.title))} onPick={pick}/>)}
    <div ref={sentinel} className="py-3 text-center text-sm text-ink-3">{loading?"불러오는 중…":error?<button onClick={next}>다시 불러오기</button>:null}</div>
  </section>;
}
