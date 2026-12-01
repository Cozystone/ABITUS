"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useShell, useT } from "@/components/shell/ShellContext";
import type { EntityCandidate } from "@/lib/providers/types";

type Suggestion = { id: string; candidate: EntityCandidate };

function selection(items: Suggestion[], kept: string[]) {
  const titles = new Set(kept.map((s) => s.normalize("NFKC").trim().toLowerCase()));
  const groups = { picture: [] as Suggestion[], music: [] as Suggestion[], writing: [] as Suggestion[] };
  for (const item of items) {
    const c = item.candidate;
    const key = c.title.normalize("NFKC").trim().toLowerCase();
    if (titles.has(key)) continue;
    const group = c.kind === "text" ? groups.writing : c.kind === "album" || c.kind === "music" ? groups.music : c.kind === "image" || c.kind === "artwork" ? groups.picture : null;
    if (!group || (!c.coverUrl && group === groups.picture)) continue;
    titles.add(key);
    group.push(item);
  }
  return [groups.picture.shift(), groups.music.shift(), groups.picture.shift(), groups.writing.shift(), ...groups.picture, ...groups.writing, ...groups.music].filter((item): item is Suggestion => !!item).slice(0, 5);
}

export function GalleryPicks({ initial, kept }: { initial: Suggestion[]; kept: string[] }) {
  const { locale, kind } = useT();
  const { bump } = useShell();
  const ko = locale === "ko";
  const [items, setItems] = useState(initial);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const request = useRef<Promise<{ items: Suggestion[] }> | null>(null);
  const needsPicks = !selection(initial, kept).some(it => ["image", "artwork"].includes(it.candidate.kind));
  useEffect(() => {
    if (!needsPicks) return;
    let active = true;
    let share = 20;
    try {
      const value = localStorage.getItem("abitus.unseen");
      if (value !== null && Number.isFinite(Number(value))) share = Math.max(0, Math.min(40, Number(value)));
    } catch {}
    request.current ??= api("/api/discover", { method: "POST", json: { unseenShare: share / 100 } });
    request.current.then(result => { if (active) setItems(result.items); }).catch(() => {}).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [needsPicks]);

  async function save(id: string) {
    setSaving(true);
    try {
      await api("/api/discover?action=respond", { method: "POST", json: { id, action: "save" } });
      setItems(prev => prev.filter(item => item.id !== id));
      setMessage(ko ? "담았어요." : "Saved.");
      bump();
    } catch { setMessage(ko ? "담지 못했어요." : "Couldn’t save."); }
    finally { setSaving(false); }
  }

  const shown = selection(items.filter(item => !failed.has(item.id)), kept);
  return <section className="mb-6 border-b border-line pb-5" aria-label={ko ? "발견" : "Discover"}>
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="t-h">{ko ? "내 취향에서 발견" : "From your collection"}</h2>
      <Link className="t-small text-ink-2 hover:underline" href="/w/discover">{ko ? "발견하기" : "Discover"} ↗</Link>
    </div>
    <div className="flex gap-4 overflow-x-auto pb-1">
      {shown.map(({id, candidate: c}) => <article key={id} className="w-40 min-w-0 shrink-0 md:w-[calc((100%-4rem)/5)]">
        <div className="relative">
          {c.coverUrl ? <img onError={() => setFailed(prev => new Set(prev).add(id))} src={c.coverUrl} alt="" referrerPolicy="no-referrer" className="h-32 w-full rounded-lg object-cover md:h-36" /> :
            <p className="serif line-clamp-4 h-32 rounded-lg bg-surface-2 p-3 md:h-36">{c.description || c.title}</p>}
          <button disabled={saving} onClick={() => save(id)} aria-label={(ko ? "담기 · " : "Save · ") + c.title} className="absolute bottom-1 right-1 grid size-9 place-items-center rounded-full bg-bg text-xl shadow-sm">+</button>
        </div>
        <p className="mt-2 line-clamp-2 text-sm font-semibold">{c.title}</p>
        <p className="t-small truncate text-ink-3">{c.attributes.isBook ? (ko ? "책" : "Book") : kind(c.kind)} · {String(c.attributes.credit || c.subtitle || c.provider)}</p>
      </article>)}
    </div>
    <p role="status" className="t-small text-ink-3">{message || (!shown.length ? (!loaded && needsPicks ? (ko ? "찾는 중…" : "Looking…") : (ko ? "아직 없어요." : "Nothing yet.")) : "")}</p>
  </section>;
}
