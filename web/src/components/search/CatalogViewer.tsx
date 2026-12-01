"use client";
import { useT } from "@/components/shell/ShellContext";
import { ItemExplanation } from "@/components/ItemExplanation";
import { metadataText,youtubeVideo } from "@/lib/display-metadata";
import { api } from "@/lib/client";
import { VisualPanel, editorialCover } from "@/components/gallery/VisualPanel";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Tile } from "@/lib/palette";

export function CatalogViewer({item,related,onSelect,onClose,onPick}:{item:Tile;related:Tile[];onSelect:(t:Tile)=>void;onClose:()=>void;onPick:(t:Tile)=>Promise<void>}) {
  const {locale}=useT();
  const dialog=useRef<HTMLDialogElement>(null);
  const [message,setMessage]=useState("");
  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{setMessage("");dialog.current?.scrollTo(0,0);},[item.id]);
  const c=item.candidate, ids=c.externalIds;
  const youtube=youtubeVideo(ids,c.providerUrl);
  const social=c.provider==="instagram" && c.providerUrl?.match(/^https:\/\/(?:www\.)?instagram\.com\/(p|reel)\/([\w-]+)/);
  const embed=social ? "https://www.instagram.com/"+social[1]+"/"+social[2]+"/embed/" : ids.deezer_track && /^\d+$/.test(ids.deezer_track)
    ? "https://widget.deezer.com/widget/dark/track/"+ids.deezer_track
    : youtube ? "https://www.youtube-nocookie.com/embed/"+youtube
    : c.kind==="video" && ids.archive ? "https://archive.org/embed/"+encodeURIComponent(ids.archive) : null;
  const [clip,setClip]=useState<{id:string;url:string|null}|null>(null);
  useEffect(()=>{
    if(!ids.deezer_track)return;
    const controller=new AbortController();
    api<{url:string|null}>("/api/catalog/preview?track="+encodeURIComponent(ids.deezer_track),{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setClip({id:item.id,url:r.url});}).catch(()=>{});
    return ()=>controller.abort();
  },[item.id,ids.deezer_track]);
  const topics=[...new Set([c.attributes.artist,c.attributes.author,...(c.tags??[])].filter((v):v is string=>typeof v==="string" && !!v.trim()))].slice(0,4);
  const [more,setMore]=useState<Tile[]>([]);
  const artist=typeof c.attributes.artist==="string"?c.attributes.artist:c.kind==="artist"?c.title:undefined;
  const topic=artist || topics[0] || c.title;
  const source=c.attributes.facet?"context":artist?"music":c.kind==="video"?"video":c.attributes.isBook?"reading":"images";
  useEffect(()=>{
    setMore([]);
    const controller=new AbortController();
    api<{items:Tile[]}>("/api/catalog?"+new URLSearchParams({q:topic,source}),{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setMore(r.items);}).catch(()=>{});
    return ()=>controller.abort();
  },[topic,source]);
  const nearby=related.filter(t=>t.id!==item.id).sort((a,b)=>Number(b.candidate.kind===c.kind)-Number(a.candidate.kind===c.kind)).slice(0,6);
  const next=[...nearby,...more.filter(t=>t.id!==item.id && !nearby.some(n=>n.id===t.id))].slice(0,8);
  return <dialog ref={dialog} onCancel={onClose} onClick={e=>{if(e.target===dialog.current)onClose();}} aria-label={c.title}
    className="fixed inset-0 m-0 h-dvh max-h-none max-w-none w-screen overflow-y-auto bg-bg text-ink shadow-2xl backdrop:bg-black/60">
    <div className="p-5 md:p-8"><div className="mb-5 flex justify-start"><button autoFocus className="chip" onClick={onClose}>← 돌아가기</button></div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"><div className="grid gap-5 rounded-2xl bg-surface-2 p-5 md:grid-cols-[1.6fr_1fr] xl:sticky xl:top-5">
        <div>{ids.deezer_track && c.coverUrl && <img className="mx-auto mb-3 aspect-square max-h-[38vh] rounded-xl object-contain" src={c.coverUrl} alt={c.title}/>}
          {clip?.id===item.id && clip.url ? <audio key={item.id} controls preload="none" className="w-full" aria-label={c.title+" 미리 듣기"} src={clip.url} onError={()=>setClip({id:item.id,url:null})}/> : embed ? <iframe key={embed} title={c.title+" 플레이어"} src={embed} allow="encrypted-media; fullscreen; autoplay" allowFullScreen className={social?"h-[65vh] w-full rounded-xl":c.kind==="music"?"h-52 w-full rounded-xl":"aspect-video w-full rounded-xl"}/>
          :c.coverUrl ? <img src={c.coverUrl} alt={c.title} className="mx-auto max-h-[77vh] w-full rounded-xl object-contain"/>:<VisualPanel seed={c.title}/>}</div>
        <div><small>{c.provider}</small><h2 className="my-2 text-3xl font-semibold">{c.title}</h2><p>{metadataText(c.subtitle,locale,c.attributes.descriptionKo)}</p><ItemExplanation key={item.id+locale} locale={locale} candidate={c}/>
        {c.description && c.description!==c.subtitle && <p className="my-3 text-sm">{metadataText(c.description,locale)}</p>}
        {typeof c.attributes.firstSentence==="string" && <blockquote className="my-4 border-l-2 border-line pl-3 text-sm">{c.attributes.firstSentence}</blockquote>}
        <div className="my-4 flex flex-wrap gap-2">{topics.map(t=><Link key={t} className="chip" href={"/w/search?q="+encodeURIComponent(t)} onClick={onClose}>{t}</Link>)}</div>
        <button className="btn btn-primary" onClick={()=>void onPick(item).then(()=>setMessage("픽했어요.")).catch(()=>setMessage("다시 시도하세요."))}>픽하기</button>
        {c.providerUrl && <a className="chip ml-2" href={c.providerUrl} target="_blank" rel="noreferrer">{c.attributes.isBook?"책 보기":"원본 열기"} ↗</a>}<span role="status">{message}</span></div>
      </div>
      {!!next.length && <aside><h3 className="mb-3 font-semibold">이어서 보기</h3><div className="grid grid-cols-2 gap-3 2xl:grid-cols-3">{next.map(t=><button key={t.id} className="overflow-hidden rounded-xl bg-surface-2 text-left" onClick={()=>onSelect(t)}>
        {<img loading="lazy" className="aspect-[4/5] w-full object-contain" src={t.candidate.coverUrl||editorialCover(t.candidate.title)} alt=""/>}<span className="block truncate p-2 text-sm">{t.candidate.title}</span></button>)}</div></aside>}
      </div>
    </div></dialog>;
}
