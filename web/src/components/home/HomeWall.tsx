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

// Partition the ordered tiles into complete rows, including the last one.
function rowWidths(ratios: number[], width: number) {
  const target = width < 550 ? 137 : width < 900 ? 180 : 215;
  const cost = new Array<number>(ratios.length + 1).fill(Infinity);
  const next = new Array<number>(ratios.length);
  cost[ratios.length] = 0;
  for (let start = ratios.length - 1; start >= 0; start--) {
    let sum = 0;
    for (let end = start; end < ratios.length; end++) {
      sum += ratios[end];
      const height = (width - (end - start) * 8) / sum;
      if (height <= 0) break;
      const penalty = Math.log(height / target) ** 2 + cost[end + 1];
      if (penalty < cost[start]) { cost[start] = penalty; next[start] = end + 1; }
    }
  }
  const sizes: number[] = [];
  for (let start = 0; start < ratios.length; start = next[start]) {
    const row = ratios.slice(start, next[start]);
    const height = (width - (row.length - 1) * 8) / row.reduce((a, b) => a + b, 0);
    sizes.push(...row.map(ratio => Math.floor(height * ratio * 10) / 10));
  }
  return sizes;
}

export function HomeWall({ initial, kept }: { initial: Suggestion[]; kept: string[] }) {
  const { locale } = useT();
  const { bump } = useShell();
  const ko = locale === "ko";
  const wall = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!wall.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(wall.current);
    return () => observer.disconnect();
  }, []);
  const [items, setItems] = useState(initial);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [ratios, setRatios] = useState<Record<string, number>>({});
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
  const aspects = shown.map(({id, candidate: c}) => {
    const w = Number(c.attributes.width), h = Number(c.attributes.height);
    return ratios[id] ?? (w > 0 && h > 0 ? w / h : 1);
  });
  const sizes = width ? rowWidths(aspects, width) : [];
  return <section aria-label={ko ? "취향 추천" : "For you"}>
    <div ref={wall} className="flex flex-wrap items-start gap-2">
      {shown.map(({ id, candidate: c }, index) => {
        const ratio = aspects[index];
        const captureSize = (img: HTMLImageElement) => {
          if (!img.naturalWidth || !img.naturalHeight) return;
          const measured = img.naturalWidth / img.naturalHeight;
          setRatios(prev => prev[id] === measured ? prev : { ...prev, [id]: measured });
        };
        const text = c.description || c.title;
        const credit = String(c.attributes.credit || c.subtitle || c.provider);
        const source = c.providerUrl && /^https?:\/\//.test(c.providerUrl) ? c.providerUrl : undefined;
        return <figure key={id} style={{ width: sizes[index] ?? "calc(50% - 4px)", aspectRatio: ratio }}
          className="group relative min-w-0 max-w-full overflow-hidden rounded-lg bg-surface-2">
          <a className="block h-full w-full" href={source} target="_blank" rel="noreferrer" aria-label={c.title} title={c.title}>
            {c.coverUrl ? <img src={c.coverUrl} alt={c.title} referrerPolicy="no-referrer"
              ref={node => { if (node?.complete && node.naturalWidth) captureSize(node);
                else if (node?.complete && !node.naturalWidth) setFailed(prev => prev.has(id) ? prev : new Set(prev).add(id)); }}
              onLoad={event => captureSize(event.currentTarget)}
              onError={() => setFailed(prev => new Set(prev).add(id))}
              className="block h-full w-full object-contain" /> :
              <blockquote className="serif flex h-full items-center overflow-hidden p-4 text-base leading-snug md:text-xl"><span className="line-clamp-6">{text}</span></blockquote>}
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
