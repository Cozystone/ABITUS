"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";

export function BrowserCapture() {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    const draft = params.get("page");
    if (draft && /^https?:\/\//i.test(draft)) {
      setUrl(draft);
      setTitle((params.get("title") || "").slice(0, 300));
      history.replaceState(null, "", location.pathname);
    }
  }, []);
  async function save() {
    setBusy(true);
    try {
      const target = new URL(url);
      if (!["https:", "http:"].includes(target.protocol) || target.username || target.password) throw new Error();
      await api("/api/capture/save", { method: "POST", json: { candidate: {
        kind: "url", title: title.trim() || target.hostname, provider: "manual", providerUrl: target.href, externalIds: { url: target.href }, attributes: { url: target.href }, confidence: 1
      } } });
      setUrl(""); setMessage("담았어요.");
    } catch { setMessage("링크를 담지 못했어요."); }
    finally { setBusy(false); }
  }
  return <section className="mt-5 border-b border-line pb-5">
    <button draggable type="button" className="chip cursor-grab"
      onDragStart={e => {
        const dest = JSON.stringify(location.origin + "/w/import#page=");
        const bookmark = "javascript:(()=>{if(/^https?:$/.test(location.protocol))window.open(" + dest + "+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title.slice(0,300)),'_blank','noopener,noreferrer')})()";
        e.dataTransfer.setData("text/uri-list", bookmark);
        e.dataTransfer.setData("text/plain", bookmark);
      }} onClick={() => setMessage("이 버튼을 브라우저 북마크바로 끌어 놓으세요.")}>ABITUS에 담기 ↗</button>
    {url && <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); void save(); }}>
      <input className="input min-w-0 flex-1" aria-label="페이지 제목" placeholder="제목" maxLength={300} value={title} onChange={e => setTitle(e.target.value)} />
      <input type="url" required className="input min-w-0 flex-1" aria-label="담을 페이지 주소" value={url} onChange={e => setUrl(e.target.value)} />
      <button disabled={busy} className="btn">담기</button></form>}
    {message && <p className="t-small mt-2" role="status">{message}</p>}
  </section>;
}
