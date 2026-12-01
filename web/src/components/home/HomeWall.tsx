"use client";

import {preferences,readLight,lightDistance,tasteScore} from "@/lib/taste-lens";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/shell/ShellContext";
import { api } from "@/lib/client";
import { medium } from "@/lib/engine/medium-affinity";

import { CatalogViewer } from "@/components/search/CatalogViewer";
import { balanceTiles, paletteCategory, type Tile } from "@/lib/palette";

function TypeCover({item}:{item:Tile}) {
  const c=item.candidate;
  const quote=Boolean(c.attributes.isQuote);
  const palettes=[["#ede4cd","#463b26"],["#dbe3db","#263d34"],["#e5dce6","#49394b"],["#dce3e9","#283a4a"]];
  const [background,color]=palettes[Array.from(c.title).reduce((sum,ch)=>sum+ch.charCodeAt(0),0)%palettes.length];
  return <div style={{background,color}} className="palette-type">
    {quote ? <blockquote translate="no">{c.title}</blockquote> : <h3 translate="no">{c.title}</h3>}
    {c.subtitle && <cite>{c.subtitle}</cite>}
  </div>;
}

export function PaletteTiles({items, onPick,onDismiss}: { items:Tile[]; onPick:(item:Tile)=>Promise<void>; onDismiss?:(item:Tile)=>Promise<void> }) {
  const {locale,kind}=useT();
  const [active,setActive]=useState<Tile|null>(null);
  const [pending,setPending]=useState<Set<string>>(new Set());
  const [saved,setSaved]=useState<Set<string>>(new Set());
  const [broken,setBroken]=useState<Set<string>>(new Set());
  const [error,setError]=useState("");
  const wall=useRef<HTMLDivElement>(null);
  const [columns,setColumns]=useState(4);
  const placements=useRef({columns:0,lanes:new Map<string,number>()});
  const measured=useRef(new Map<string,number>());
  const queried=useRef(new Set<string>());
  const [covers,setCovers]=useState<Record<string,string>>({});
  useEffect(()=>{
    const node=wall.current;if(!node)return;
    const resize=()=>setColumns(Math.max(2,Math.min(6,Math.round(node.clientWidth/270))));
    resize();const ro=new ResizeObserver(resize);ro.observe(node);return ()=>ro.disconnect();
  },[]);
  useEffect(()=>{
    const ids=[...new Set(items.filter(t=>!t.candidate.coverUrl || broken.has(t.id)).map(t=>t.candidate.externalIds.wikidata).filter(id=>/^Q\d+$/.test(id)&&!queried.current.has(id)))];
    for(let i=0;i<ids.length;i+=40){
      const batch=ids.slice(i,i+40);batch.forEach(id=>queried.current.add(id));
      void api<{images:Record<string,string>}>("/api/subject-images",{method:"POST",json:{ids:batch}}).then(r=>setCovers(prev=>({...prev,...r.images}))).catch(()=>{});
    }
  },[items,broken]);
  if(placements.current.columns!==columns)placements.current={columns,lanes:new Map()};
  const lanes=Array.from({length:columns},()=>[] as Tile[]),heights=Array<number>(columns).fill(0);
  items.forEach(t=>{
    const ratio=measured.current.get(t.id) || Number(t.candidate.attributes.height)/Number(t.candidate.attributes.width);
    const lane=placements.current.lanes.get(t.id)??heights.indexOf(Math.min(...heights));
    placements.current.lanes.set(t.id,lane);lanes[lane].push(t);
    heights[lane]+=0.045+(Number.isFinite(ratio)&&ratio>0?ratio:1);
  });
  async function pick(item:Tile) {
    setPending(prev=>new Set(prev).add(item.id));
    try { await onPick(item); setSaved(prev=>new Set(prev).add(item.id)); }
    catch { setError(locale==="ko"?"담지 못했어요.":"Could not save."); }
    finally { setPending(prev=>{const next=new Set(prev);next.delete(item.id);return next;}); }
  }
  return <><div ref={wall} className="flex items-start gap-3">
    {lanes.map((lane,n)=><div key={n} className="flex min-w-0 flex-1 flex-col gap-3">{lane.map((item,index)=>{
      const c=item.candidate,type=medium(c.kind);
      const verified=covers[c.externalIds.wikidata];
      const src=(!broken.has(item.id) && c.coverUrl) || verified;
      const image=src && !broken.has(item.id+"|"+src);
      return <article key={item.id} className="group relative w-full break-inside-avoid overflow-hidden rounded-xl bg-surface-2 align-top">
        <button type="button" onClick={()=>setActive(src?{...item,candidate:{...c,coverUrl:src}}:item)} title={c.title} className="block w-full text-left [&>div:first-child]:w-full">
        {image ? <div className="w-full"><img src={src.startsWith("/samples/")?src.replace(/\.webp$/, ".thumb.webp"):src} aria-label={c.title} alt="" loading={index<2?"eager":"lazy"} fetchPriority={index===0?"high":"auto"} decoding="async" referrerPolicy="no-referrer"
          style={{aspectRatio:"auto "+(Number(c.attributes.width)||1)+" / "+(Number(c.attributes.height)||1)}} width={Number(c.attributes.width)||undefined} height={Number(c.attributes.height)||undefined}
          ref={node=>{if(!node?.complete)return;if(node.naturalWidth<8 || node.naturalHeight<8){setBroken(prev=>prev.has(item.id+"|"+src)?prev:new Set(prev).add(item.id).add(item.id+"|"+src));}else measured.current.set(item.id,node.naturalHeight/node.naturalWidth);}} onLoad={e=>{const im=e.currentTarget;if(im.naturalWidth<8 || im.naturalHeight<8){setBroken(prev=>new Set(prev).add(item.id).add(item.id+"|"+src));return;}measured.current.set(item.id,im.naturalHeight/im.naturalWidth);}} onError={()=>setBroken(prev=>new Set(prev).add(item.id).add(item.id+"|"+src))} className="block h-auto w-full" /></div> :
          <TypeCover item={item}/>}
        </button>
        {type!=="visual" && <span className="pointer-events-none absolute left-2 top-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 rounded-full bg-bg/95 px-2 py-1 text-xs">{type==="reading"?(locale==="ko"?"읽기":"Read"):c.kind==="video"?"▶":kind(c.kind)}</span>}
        {image && <p className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-7 text-white ${c.kind==="video"?"opacity-100":"opacity-0"} group-focus-within:opacity-100 group-hover:opacity-100`}><strong className="block truncate text-sm">{c.title}</strong><small className="block truncate">{String(c.attributes.credit || c.subtitle || c.provider)}</small></p>}
        {onDismiss && <button title="관심 없음" aria-label={"관심 없음 · "+c.title} className="absolute right-12 top-2 rounded-full bg-bg/95 px-2 py-2 text-xs md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100" onClick={()=>void onDismiss(item).catch(()=>setError("비추천을 저장하지 못했어요."))}>관심 없음</button>}
        <button title="좋아요 · 나의 세계에 픽" className="absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-bg/95 text-lg shadow-sm md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 disabled:opacity-100" disabled={saved.has(item.id)||pending.has(item.id)} aria-label={(locale==="ko"?"픽하기 · ":"Pick · ")+c.title} onClick={()=>pick(item)}>{saved.has(item.id)?"✓":pending.has(item.id)?"…":"+"}</button>
      </article>;
    })}</div>)}
  </div>{active && <CatalogViewer item={active} related={items} onSelect={setActive} onClose={()=>setActive(null)} onPick={onPick}/>} {error && <p role="alert">{error}</p>}</>;
}

export function HomeWall({seed,initial,version,workspace,personal,hiddenTitles}:{seed:number;hiddenTitles:string[];initial:Tile[];version:string;workspace:string;personal:boolean}) {
  const [hidden,setHidden]=useState(()=>new Set(hiddenTitles));
  const [first]=useState(()=>initial.slice(0,24));
  const reserve=useRef(initial.slice(24));
  const [batches,setBatches]=useState<Tile[][]>([]);
  const [more,setMore]=useState(true);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const cursor=useRef(0), lock=useRef(false), sentinel=useRef<HTMLDivElement>(null);
  const ranked=useRef<Promise<{items:Tile[]}>|null>(null);
  const touched=useRef(false);
  const seen=useRef(new Set<string>());
  const router=useRouter();
  useEffect(()=>{
    let day=Math.floor(Date.now()/86400000);
    function refreshDay(){
      const today=Math.floor(Date.now()/86400000);
      if(document.visibilityState==="visible" && today!==day){
        day=today;ranked.current=null;router.refresh();
      }
    }
    const timer=window.setInterval(refreshDay,60000);
    document.addEventListener("visibilitychange",refreshDay);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refreshDay);};
  },[router]);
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
        if(matches.length && matches.length===saved.ids.length && matches.every((m:Tile)=>first.some(it=>it.id===m.id))){return;}
      }
    }catch{}
    ranked.current??=api("/api/discover",{method:"POST",json:{surface:"home",unseenShare:share}});
    ranked.current.then(r=>{
      if(!live || !r.items.length || touched.current)return;
      let people=0;
      const combined=balanceTiles(r.items).filter(t=>paletteCategory(t.candidate)!=="person" || ++people<=2);
      if(!combined.length)return;
      const fresh=combined.filter(it=>{
        const key=it.candidate.title.trim().toLowerCase();
        if(seen.current.has(key) || first.some(t=>t.candidate.title.trim().toLowerCase()===key))return false;
        seen.current.add(key);return true;
      });
      if(fresh.length)setBatches(prev=>[...prev,fresh]);
      try{localStorage.setItem(cacheKey,JSON.stringify({version,share,ids:combined.map(it=>it.id)}));}catch{}
    }).catch(()=>{});
    return ()=>{live=false;};
  },[initial,personal,cacheKey,version]);
  async function next() {
    if(lock.current || !more)return;
    lock.current=true;setLoading(true);setError("");
    if(reserve.current.length){
      const ready=reserve.current.splice(0,12).filter(t=>!seen.current.has(t.candidate.title.trim().toLowerCase()));
      ready.forEach(t=>seen.current.add(t.candidate.title.trim().toLowerCase()));
      if(ready.length)setBatches(prev=>[...prev,ready]);
    }
    try {
      const page=cursor.current;
      const results=await Promise.allSettled(["pictures","culture"].map(async group=>{
      const r=await api<{items:Tile[];hasMore:boolean}>("/api/palette?"+new URLSearchParams({page:String(page),seed:String(seed),group}));
      const fresh=r.items.filter(it=>{
        const title=it.candidate.title.toLowerCase().trim();
        if(seen.current.has(title) || first.some(x=>x.candidate.title.toLowerCase().trim()===title))return false;
        seen.current.add(title);return true;
      });
      const prefs=preferences(workspace);
      if(prefs.length && fresh.length){
        const tones=prefs.filter(p=>p.light).slice(0,4);
        const scored=await Promise.all(fresh.slice(0,20).map(async t=>{
          const v=tones.length?await Promise.race([readLight(t.candidate.coverUrl),new Promise<null>(resolve=>setTimeout(()=>resolve(null),200))]):null;
          const color=v?Math.max(0,...tones.map((p,i)=>(1-lightDistance(v,p.light!))/(1+i*0.2))):0;
          return {t,score:tasteScore(t,prefs)+color};
        }));
        const ordered=balanceTiles([...scored.sort((a,b)=>b.score-a.score).map(r=>r.t),...fresh.slice(20)]);
        setBatches(prev=>[...prev,ordered]);
      }else if(fresh.length)setBatches(prev=>[...prev,fresh]);
      return r.hasMore;
      }));
      if(results.every(r=>r.status==="rejected"))throw new Error();
      cursor.current++;
      setMore(reserve.current.length>0 || results.some(r=>r.status==="fulfilled" && r.value));
    } catch {setError("불러오지 못했어요.");} finally {lock.current=false;setLoading(false);}
  }
  const load=useRef(next);
  useEffect(()=>{load.current=next;});
  useEffect(()=>{void load.current();},[]);
  useEffect(()=>{
    if(!more || error || loading || !sentinel.current)return;
    const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void load.current();},{root:document.getElementById("main"),rootMargin:"0px 0px 2400px 0px"});
    obs.observe(sentinel.current);return ()=>obs.disconnect();
  },[more,error,loading]);
  async function pick(item:Tile) {
    touched.current=true;
    if(item.id.startsWith("rec_"))await api("/api/discover?action=respond",{method:"POST",json:{id:item.id,action:"save"}});
    else await api("/api/pick",{method:"POST",json:{candidate:item.candidate}});
  }
  async function dismiss(item:Tile) {
    const key=item.candidate.title.trim().toLowerCase();
    touched.current=true;
    setHidden(prev=>new Set(prev).add(key));
    try {
      if(item.id.startsWith("rec_"))await api("/api/discover?action=respond",{method:"POST",json:{id:item.id,action:"dismiss"}});
      else await api("/api/pick",{method:"POST",json:{candidate:item.candidate,action:"dismiss"}});
    } catch(e) {
      setHidden(prev=>{const next=new Set(prev);next.delete(key);return next;});throw e;
    }
  }
  const visible=(items:Tile[])=>items.filter(it=>!hidden.has(it.candidate.title.toLowerCase().trim()));
  return <section aria-label="취향 팔레트"><PaletteTiles items={visible([...first,...batches.flat()])} onDismiss={dismiss} onPick={pick}/>
    <div ref={sentinel} className="py-3 text-center text-sm text-ink-3">{loading?"불러오는 중…":error?<button onClick={next}>다시 불러오기</button>:null}</div>
  </section>;
}
