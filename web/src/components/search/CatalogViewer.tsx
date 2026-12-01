"use client";
import {readLight,lightDistance,remember,sceneMatch,sceneWords,type Lens} from "@/lib/taste-lens";
import { useShell,useT } from "@/components/shell/ShellContext";
import { ItemExplanation } from "@/components/ItemExplanation";
import { metadataText,youtubeVideo } from "@/lib/display-metadata";
import { api } from "@/lib/client";
import { rankCatalog } from "@/lib/catalog-rank";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Tile } from "@/lib/palette";

export function CatalogViewer({item,related,onSelect,onClose,onPick}:{item:Tile;related:Tile[];onSelect:(t:Tile)=>void;onClose:()=>void;onPick:(t:Tile)=>Promise<void>}) {
  const {locale}=useT();
  const {workspaceId}=useShell();
  const [choice,setChoice]=useState<{id:string;lens:Lens}|null>(null);
  const [lights,setLights]=useState<{id:string;tiles:Tile[]}|null>(null);
  const lens=choice?.id===item.id?choice.lens:null;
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
  const film=c.kind==="film" || Boolean(ids.archive && c.kind==="video");
  const pool=rankCatalog({related:[...related,...more]},"","",false).filter(t=>{
    const other=t.candidate;
    return t.id!==item.id && other.title.trim().toLowerCase()!==c.title.trim().toLowerCase()
      && Boolean(other.coverUrl) && other.coverUrl!==c.coverUrl
      && (!film || other.kind==="film" || other.kind==="video");
  });
  const title=locale==="ko" && film && (c.year===1995 || /1995/.test(c.title)) && /^love letter(?:\s*\(?1995\)?)?$/i.test(c.title.trim()) ? "러브레터 (1995)" : c.title;
  function choose(value:Lens){
    setChoice({id:item.id,lens:value});
    if(value==="scene")remember(workspaceId,{terms:[...sceneWords(item)].slice(0,12),light:null});
    else void readLight(c.coverUrl).then(light=>{if(light)remember(workspaceId,{terms:[],light});});
  }
  useEffect(()=>{
    if(lens!=="light")return;
    let live=true;
    const candidates=Array.from(new Map([...related,...more].filter(t=>t.candidate.coverUrl && t.candidate.coverUrl!==c.coverUrl).map(t=>[t.candidate.coverUrl,t])).values()).slice(0,20);
    void (async()=>{
      const reference=await readLight(c.coverUrl);
      const scored=reference?await Promise.all(candidates.map(async t=>{
        const v=await readLight(t.candidate.coverUrl);return {t,distance:v?lightDistance(reference,v):Infinity};
      })):[];
      if(live)setLights({id:item.id,tiles:scored.filter(r=>Number.isFinite(r.distance)).sort((a,b)=>a.distance-b.distance).map(r=>r.t)});
    })();
    return ()=>{live=false;};
  },[lens,item.id,c.coverUrl,related,more]);
  const next=lens==="light"?(lights?.id===item.id?lights.tiles:[]):pool.map(t=>({t,score:sceneMatch(item,t)}))
    .filter(r=>r.score>0).sort((a,b)=>b.score-a.score).map(r=>r.t);
  return <dialog ref={dialog} onCancel={onClose} onClick={e=>{if(e.target===dialog.current)onClose();}} aria-label={c.title}
    className="fixed inset-0 m-0 h-dvh max-h-none max-w-none w-screen overflow-y-auto bg-bg text-ink shadow-2xl backdrop:bg-black/60">
    <div className="mx-auto max-w-[1600px] p-5 font-sans font-medium md:p-8"><div className="mb-5 flex justify-start"><button autoFocus className="chip" onClick={onClose}>← 돌아가기</button></div>
      <div className="grid items-start gap-6 "><div className="grid gap-5 rounded-2xl bg-surface-2 p-5 md:grid-cols-[1.6fr_1fr] ">
        <div>{ids.deezer_track && c.coverUrl && <img className="mx-auto mb-3 aspect-square max-h-[38vh] rounded-xl object-contain" src={c.coverUrl} alt={c.title}/>}
          {clip?.id===item.id && clip.url ? <audio key={item.id} controls preload="none" className="w-full" aria-label={c.title+" 미리 듣기"} src={clip.url} onError={()=>setClip({id:item.id,url:null})}/> : embed ? <iframe key={embed} title={c.title+" 플레이어"} src={embed} allow="encrypted-media; fullscreen; autoplay" allowFullScreen className={social?"h-[65vh] w-full rounded-xl":c.kind==="music"?"h-52 w-full rounded-xl":"aspect-video w-full rounded-xl"}/>
          :c.coverUrl ? <img src={c.coverUrl} alt={c.title} className="mx-auto max-h-[77vh] w-full rounded-xl object-contain"/>:<div className="grid min-h-48 place-items-center rounded-xl bg-surface p-6">{c.title}</div>}</div>
        <div><small>{String(c.attributes.credit||c.provider)} {typeof c.attributes.licenseUrl==="string" && c.attributes.licenseUrl.startsWith("https://creativecommons.org/") && <a className="underline" href={c.attributes.licenseUrl} target="_blank" rel="noreferrer">라이선스 ↗</a>}</small><h2 translate="no" className="my-2 text-3xl font-bold">{title}</h2><p>{metadataText(c.subtitle,locale,c.attributes.descriptionKo)}</p><ItemExplanation key={item.id+locale} locale={locale} candidate={c}/>
        {c.description && c.description!==c.subtitle && <p className="my-3 text-sm">{metadataText(c.description,locale)}</p>}
        {typeof c.attributes.firstSentence==="string" && <blockquote className="my-4 border-l-2 border-line pl-3 text-sm">{c.attributes.firstSentence}</blockquote>}
        <div className="my-4 flex flex-wrap gap-2">{topics.map(t=><Link key={t} className="chip" href={"/w/search?q="+encodeURIComponent(t)} onClick={onClose}>{t}</Link>)}</div>
        <button disabled={message==="픽했어요."} aria-pressed={message==="픽했어요."} className="btn btn-primary" onClick={()=>void onPick(item).then(()=>setMessage("픽했어요.")).catch(()=>setMessage("다시 시도하세요."))}>{message==="픽했어요."?"♥ 픽했어요":"♡ 픽하기"}</button>
        {c.providerUrl && <a className="chip ml-2" href={c.providerUrl} target="_blank" rel="noreferrer">{c.attributes.isBook?"책 보기":"원본 열기"} ↗</a>}<span role="status">{message==="픽했어요."?"":message}</span></div>
      </div>
      {<aside><h3 className="mb-3 font-semibold">{locale==="ko"?"이어서 보기":"Explore more"}</h3>
        <div className="mb-3 flex gap-2"><button className="chip" aria-pressed={!lens} onClick={()=>setChoice(null)}>{locale==="ko"?"전체":"All"}</button><button className="chip" aria-pressed={lens==="scene"} onClick={()=>choose("scene")}>{locale==="ko"?"이 장면·주제":"Subject"}</button>
        {c.coverUrl && <button className="chip" aria-pressed={lens==="light"} onClick={()=>choose("light")}>{locale==="ko"?"이 빛·색감":"Light & color"}</button>}</div>
        {!next.length && <p className="t-small" role="status">{lens==="light" && lights?.id!==item.id?"이미지 비교 중…":"현재 후보에서 가까운 결과를 찾지 못했어요."}</p>}
        <div className="columns-2 gap-4 md:columns-4 xl:columns-5">{next.slice(0,8).map(t=><button key={t.id} className="mb-4 block w-full break-inside-avoid overflow-hidden rounded-xl text-left" onClick={()=>onSelect(t)}>
        {t.candidate.coverUrl && <img loading="lazy" className="block h-auto w-full rounded-xl" src={t.candidate.coverUrl} alt=""/>}<span translate="no" className="block truncate p-2 text-sm font-semibold">{t.candidate.title}</span></button>)}</div></aside>}
      </div>
    </div></dialog>;
}
