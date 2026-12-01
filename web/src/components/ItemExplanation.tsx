"use client";
import { useState } from "react";
import { api } from "@/lib/client";
export function ItemExplanation({locale,entityId,candidate}:{locale:"ko"|"en";entityId?:string;candidate?:{title:string;subtitle?:string;tags?:string[]}}){
  const [busy,setBusy]=useState(false),[answer,setAnswer]=useState("");
  const ko=locale==="ko";
  async function explain(){
    setBusy(true);
    try{const r=await api<{text:string;ai:boolean}>("/api/item-explanation",{method:"POST",json:{locale,entityId,candidate:candidate && {title:candidate.title.slice(0,500),subtitle:(candidate.subtitle??"").slice(0,500),tags:(candidate.tags??[]).slice(0,12).map(t=>t.slice(0,200))}}});
      setAnswer((r.ai?"AI · ":"")+r.text);
    }catch{setAnswer(ko?"설명을 불러오지 못했어요.":"Could not load the explanation.");}finally{setBusy(false);}
  }
  return <div className="mt-4 text-sm leading-relaxed"><button className="chip" disabled={busy} onClick={explain}>{busy?"…":ko?"내 취향과 연결해 보기":"Explore my connection"}</button>{answer && <p role="status" className="mt-2">{answer}</p>}</div>;
}
