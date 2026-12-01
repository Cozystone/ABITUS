"use client";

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
  return [groups.picture.shift(), groups.music.shift(), groups.picture.shift(), groups.writing.shift(), ...groups.picture, ...groups.writing, ...groups.music].filter((item): item is Suggestion => !!item).slice(0, 16);
}

export function HomeWall({ initial, kept }: { initial: Suggestion[]; kept: string[] }) {
  const { locale } = useT();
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
  return <section aria-label={ko ? "취향 추천" : "For you"}>
    <div className="columns-2 gap-3 md:columns-3 xl:columns-4">
      {shown.map(({ id, candidate: c }) => {
        const text = c.description || c.title;
        const credit = String(c.attributes.credit || c.subtitle || c.provider);
        const source = c.providerUrl && /^https?:\/\//.test(c.providerUrl) ? c.providerUrl : undefined;
        return <figure key={id} className="group relative mb-3 inline-block w-full break-inside-avoid overflow-hidden rounded-xl bg-surface-2 align-top">
          <a href={source} target="_blank" rel="noreferrer" aria-label={c.title} title={c.title}>
            {c.coverUrl ? <img src={c.coverUrl} alt={c.title} referrerPolicy="no-referrer"
              ref={node => { if (node?.complete && !node.naturalWidth) setFailed(prev => prev.has(id) ? prev : new Set(prev).add(id)); }}
              onError={() => setFailed(prev => new Set(prev).add(id))}
              className="block max-h-[440px] min-h-24 w-full object-cover" /> :
              <blockquote className="serif px-5 py-9 text-xl leading-snug"><span className="line-clamp-6">{text}</span></blockquote>}
          </a>
          <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2 pt-7 text-white opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <span className="block truncate text-sm font-medium">{c.title}</span>
            <span className="block truncate text-xs">{credit}</span>
          </figcaption>
          <button disabled={saving} onClick={() => save(id)} aria-label={(ko ? "담기 · " : "Save · ") + c.title}
            className="absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-bg/95 text-xl shadow-sm md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">+</button>
        </figure>;
      })}
    </div>
    <p role="status" className="t-small text-ink-3">{message || (!shown.length && !loaded && needsPicks ? (ko ? "찾는 중…" : "Looking…") : "")}</p>
  </section>;
}
