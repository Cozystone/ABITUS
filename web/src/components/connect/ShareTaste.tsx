"use client";
import { useState } from "react";

export function ShareTaste({titles}:{titles:string[]}) {
  const [draft,setDraft]=useState(titles.length
    ? "내가 좋아하는 것들입니다. 이 취향을 바탕으로 새로운 작품을 추천해줘.\n"+titles.join("\n")
    : "내가 좋아하는 사진, 영화, 음악, 책을 알아볼 수 있도록 하나씩 질문해줘.");
  const [notice,setNotice]=useState("");
  return <section className="card my-5 p-5">
    <h2 className="t-title">내 취향으로 AI와 대화하기</h2>
    <p className="t-small my-2">보낼 내용을 고친 뒤 복사해서 대화에 붙여넣으세요.</p>
    <textarea className="input w-full" rows={4} aria-label="AI에 전할 내용" value={draft} onChange={e=>setDraft(e.target.value)}/>
    <div className="mt-2 flex flex-wrap items-center gap-2"><button className="btn btn-primary" onClick={async()=>{
      try {await navigator.clipboard.writeText(draft);setNotice("복사했어요.");}
      catch {setNotice("위 내용을 선택해 복사하세요.");}
    }}>내용 복사</button><a className="chip" target="_blank" rel="noreferrer" href="https://chatgpt.com/">ChatGPT 열기 ↗</a><a className="chip" target="_blank" rel="noreferrer" href="https://claude.ai/new">Claude 열기 ↗</a></div>
    <span role="status" className="t-small">{notice}</span>
  </section>;
}
