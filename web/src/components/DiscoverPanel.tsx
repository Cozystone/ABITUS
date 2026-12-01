"use client";
import { metadataText,youtubeVideo } from "@/lib/display-metadata";
import { ItemExplanation } from "@/components/ItemExplanation";
import { VisualPanel } from "@/components/gallery/VisualPanel";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/shell/ShellContext";
import { api } from "@/lib/client";
import type { Tile } from "@/lib/palette";

export function DiscoverPanel({initialItems,personal=false}:{initialItems:Tile[];personal?:boolean}) {
  const {locale,kind}=useT(), ko=locale==="ko";
  const [items,setItems]=useState(initialItems.slice(0,5));
  const [at,setAt]=useState(0), [busy,setBusy]=useState(false), [note,setNote]=useState("");
  const [share,setShare]=useState(20);
  const interacted=useRef(false);
  const pending=useRef<Promise<{items:Tile[]}>|null>(null);
  useEffect(()=>{
    let active=true;
    const raw=localStorage.getItem("abitus.unseen"),value=raw!==null&&Number.isFinite(+raw)?Math.min(40,Math.max(0,+raw)):20;
    setShare(value);
    if(personal){
      pending.current??=api("/api/discover",{method:"POST",json:{surface:"album",unseenShare:value/100}});
      pending.current.then(r=>{if(active&&!interacted.current&&r.items.length){setItems(r.items.slice(0,5));setAt(0);}}).catch(()=>{});
    }
    return ()=>{active=false;};
  },[personal]);
  async function refresh(){
    interacted.current=true;setBusy(true);
    try {const r=await api<{items:Tile[]}>("/api/discover",{method:"POST",json:{surface:"album",unseenShare:share/100}});
      if(r.items.length){setItems(r.items);setAt(0);setNote("");}else setNote(ko?"새 추천이 아직 없어요.":"No new picks yet.");
    }catch{setNote(ko?"다시 시도해 주세요.":"Try again.");}finally{setBusy(false);}
  }
  const tile=items[at], c=tile?.candidate;
  const [broken,setBroken]=useState("");
  const video=c && youtubeVideo(c.externalIds,c.providerUrl);
  async function respond(action:"save"|"dismiss"){
    if(!tile)return;
    interacted.current=true;setBusy(true);
    try {
      if(tile.id.startsWith("rec_"))await api("/api/discover?action=respond",{method:"POST",json:{id:tile.id,action}});
      else await api("/api/pick",{method:"POST",json:{candidate:tile.candidate,action}});
      setItems(prev=>prev.filter(it=>it.id!==tile.id));setAt(Math.max(0,Math.min(at,items.length-2)));
      setNote(action==="save"?(ko?"픽했어요.":"Picked."):"");
    }catch{setNote(ko?"다시 시도해 주세요.":"Try again.");}finally{setBusy(false);}
  }
  function move(step:number){interacted.current=true;setAt(i=>Math.max(0,Math.min(items.length-1,i+step)));}
  return <section data-testid="discover-panel" onKeyDown={e=>{if(e.target instanceof HTMLInputElement)return;if(e.key==="ArrowRight")move(1);if(e.key==="ArrowLeft")move(-1);}}>
    {!c && <VisualPanel seed="discover"/>}
    {c && <article className="grid overflow-hidden rounded-xl bg-surface-2 md:grid-cols-[1.5fr_1fr]" data-testid="discover-item">
      <div className="grid h-[46vh] min-h-64 place-items-center bg-surface md:h-[58vh]">
        {video?<iframe key={video} title={c.title} src={"https://www.youtube-nocookie.com/embed/"+video} className="aspect-video w-full" allow="encrypted-media; fullscreen" allowFullScreen/>:
          c.coverUrl && broken!==c.coverUrl?<img key={c.coverUrl} src={c.coverUrl} alt={c.title} onError={()=>setBroken(c.coverUrl!)} className="size-full min-h-0 object-contain" referrerPolicy="no-referrer"/>:
          <div className="grid size-full place-items-center bg-[repeating-linear-gradient(135deg,transparent,transparent_15px,#8881_16px)] p-10"><span className="max-w-md text-center text-3xl font-medium">{c.title}</span></div>}
      </div><div className="flex flex-col justify-between gap-8 p-6 lg:p-10">
        <div className="flex justify-between text-sm text-ink-3"><span>{kind(c.kind)}</span><span>{at+1} / {items.length}</span></div>
        <div><h2 className="display text-3xl font-semibold">{c.title}</h2><p className="mt-2 text-ink-2">{metadataText(c.subtitle,locale,c.attributes.descriptionKo)}</p><ItemExplanation key={tile.id+locale} locale={locale} candidate={c}/>
        {c.providerUrl && /^https?:\/\//.test(c.providerUrl) && <a className="t-small mt-3 block text-ink-3" href={c.providerUrl} target="_blank" rel="noreferrer">{String(c.attributes.credit||c.provider)} ↗</a>}</div>
        <div className="flex flex-wrap items-center gap-2"><button disabled={busy} className="btn btn-primary" data-testid="discover-save" onClick={()=>respond("save")}>＋ {ko?"픽하기":"Pick"}</button><button disabled={busy} data-testid="discover-dismiss" className="chip" onClick={()=>respond("dismiss")}>{ko?"관심 없음":"Not for me"}</button>
        <button className="chip ml-auto" aria-label="이전" disabled={at===0||busy} onClick={()=>move(-1)}>←</button><button className="chip" aria-label="다음" disabled={at===items.length-1||busy} onClick={()=>move(1)}>→</button></div>
      </div></article>}
    <div className="mt-4 flex flex-wrap items-center gap-5"><button data-testid="discover-run" disabled={busy} className="chip" onClick={refresh}>{ko?"다시 고르기":"New selection"}</button>
    <label className="t-small flex items-center gap-2 text-ink-3">{ko?"보지 못한 면":"Unseen side"}<input type="range" min="0" max="40" step="10" value={share} data-testid="discover-unseen" onChange={e=>{setShare(+e.target.value);localStorage.setItem("abitus.unseen",e.target.value);}}/></label>
    <span role="status" className="t-small">{note}</span></div>
  </section>;
}
