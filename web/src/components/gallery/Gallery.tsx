"use client";

/**
 * Gallery view — "What I collect." Masonry of typed media cards with editorial rhythm; search; sort; filters behind a
 * popover; multi-select; quick save to board; click opens the contextual panel. Shows a curated, dismissible sample
 * world when the archive is empty.
 */
import { VisualPanel } from "./VisualPanel";
import { useEffect, useMemo, useState } from "react";

import { useRouter, useSearchParams } from "next/navigation";
import { useShell, useT } from "@/components/shell/ShellContext";
import { Masonry, estimateTextHeight, type MasonryItem } from "./Masonry";
import { MediaCard, cardRatio, cardText, cardFeature, captionHeight, type CardEntity } from "./MediaCard";
import { ENTITY_KINDS, type EntityKind } from "@/lib/db/schema";
import { api } from "@/lib/client";

type Sort = "newest" | "oldest" | "title" | "year";

export function Gallery({ initial, q, kind }: { initial: CardEntity[]; q?: string; kind?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { openPanel, openCapture, revision, bump } = useShell();
  const { t, kind: kindLabel } = useT();
  const [entities, setEntities] = useState<CardEntity[]>(initial);
  const [sort, setSort] = useState<Sort>("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(q ?? "");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // refetch when something was captured elsewhere in the shell, and keep polling while items are still being identified
  const pendingCount = useMemo(() => entities.filter((e) => (e.attributes as { enrichment?: string }).enrichment === "pending").length, [entities]);
  useEffect(() => {
    if (revision === 0 && pendingCount === 0) return;
    const p = new URLSearchParams({ picks: "1" });
    if (q) p.set("q", q);
    if (kind) p.set("kind", kind);
    const load = () => api<{ entities: CardEntity[] }>(`/api/entities?${p.toString()}`).then((r) => setEntities(r.entities)).catch(() => {});
    if (revision > 0) load();
    if (pendingCount > 0) {
      const timer = setTimeout(load, 4000);
      return () => clearTimeout(timer);
    }
  }, [revision, q, kind, pendingCount]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  const sorted = useMemo(() => {
    const list = [...entities];
    switch (sort) {
      case "oldest":
        return list.sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
      case "title":
        return list.sort((a, b) => a.title.localeCompare(b.title));
      case "year":
        return list.sort((a, b) => (b.year ?? -1) - (a.year ?? -1));
      default:
        return list.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    }
  }, [entities, sort]);

  const list = sorted;
  const kindsPresent = useMemo(() => new Set(entities.map((e) => e.kind)), [entities]);

  async function quickSave(id: string) {
    try {
      await api("/api/board/add", { method: "POST", json: { entityId: id } });
      setToast(t("gallery.toBoard") + " ✓");
      bump();
    } catch (e) {
      setToast((e as Error).message);
    }
  }

  const sharedTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entities) for (const tag of new Set(e.tags)) {
      if (tag && !tag.startsWith("#")) counts.set(tag,(counts.get(tag) ?? 0)+1);
    }
    return [...counts].filter(([,count])=>count>1).sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,8);
  }, [entities]);
  const items: MasonryItem[] = useMemo(
    () =>
      list.map((e, i) => {
        const text = cardText(e);
        const natural = (e.attributes as { width?: number }).width ?? 0;
        const feature = (e.kind === "image" || e.kind === "artwork") && (cardFeature(e) || natural >= 560) && i % 4 === 0;
        const quote = e.kind === "text" && !!(e.attributes as { isQuote?: boolean }).isQuote;
        return {
          id: e.id,
          ratio: cardRatio(e),
          caption: captionHeight(e),
          feature,
          estimate: (w: number) => (text ? Math.min(w * 1.35, quote ? estimateTextHeight(text, w, 20, 27, 44, 8) : estimateTextHeight(text, w, 17, 27, 44, 9)) : 150),
          render: (w: number) => (
            <MediaCard
              e={e}
              width={w}
              selectable={!e.sample}
              selected={selected.has(e.id)}
              onOpen={() => (e.sample ? openCapture() : openPanel(e.id))}
              onQuickSave={e.sample ? undefined : () => quickSave(e.id)}
              onToggleSelect={() =>
                setSelected((s) => {
                  const n = new Set(s);
                  if (n.has(e.id)) n.delete(e.id);
                  else n.add(e.id);
                  return n;
                })
              }
            />
          ),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, selected, openPanel, openCapture],
  );

  function setParam(key: string, value: string | null) {
    const p = new URLSearchParams(params.toString());
    p.set("view", "gallery");
    if (value) p.set(key, value);
    else p.delete(key);
    router.push(`/w/world?${p.toString()}`);
  }

  async function addSelectedToBoard() {
    setBusy(true);
    try {
      for (const id of selected) await api("/api/board/add", { method: "POST", json: { entityId: id } });
      setToast(`${t("gallery.toBoard")} ✓ ${selected.size}`);
      setSelected(new Set());
      bump();
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="gallery">
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-[200px] flex-1 gap-2 sm:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            setParam("q", search.trim() || null);
          }}
        >
          <input className="input h-9 rounded-full px-4" placeholder={t("gallery.search")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("gallery.search")} data-testid="gallery-search" />
        </form>
        <select className="input h-9 w-auto rounded-full" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t("gallery.sort")}>
          <option value="newest">{t("gallery.sort.newest")}</option>
          <option value="oldest">{t("gallery.sort.oldest")}</option>
          <option value="title">{t("gallery.sort.title")}</option>
          <option value="year">{t("gallery.sort.year")}</option>
        </select>
        <div className="relative">
          <button className={`chip h-9 ${kind ? "border-ink text-ink" : ""}`} onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} data-testid="gallery-filters">
            {kind ? kindLabel(kind as EntityKind) : t("gallery.kinds.all")} ▾
          </button>
          {filtersOpen && (
            <div className="fade-up absolute right-0 z-20 mt-1 w-56 rounded-[var(--r-2)] border border-line bg-bg p-2 shadow-[var(--shadow-2)]" role="menu">
              <button className={`block w-full rounded px-2 py-1.5 text-left text-[13px] hover:bg-surface ${!kind ? "font-medium" : ""}`} onClick={() => { setFiltersOpen(false); setParam("kind", null); }} role="menuitem">
                {t("gallery.kinds.all")}
              </button>
              {ENTITY_KINDS.filter((k) => kindsPresent.has(k) || k === kind).map((k) => (
                <button key={k} className={`block w-full rounded px-2 py-1.5 text-left text-[13px] hover:bg-surface ${kind === k ? "font-medium" : ""}`} onClick={() => { setFiltersOpen(false); setParam("kind", k); }} role="menuitem">
                  {kindLabel(k)}
                </button>
              ))}
            </div>
          )}
        </div>
        {(q || kind) && (
          <button className="btn btn-ghost" onClick={() => router.push("/w/world?view=gallery")}>
            {t("gallery.clear")}
          </button>
        )}
        <span className="label ml-auto" data-testid="gallery-count">
          {t("gallery.items", { n: entities.length })}
        </span>
      </div>

      {!q && sharedTags.length>0 && <nav className="mb-4 flex flex-wrap gap-2" aria-label="공통 취향">{sharedTags.map(([tag])=><button className="chip" key={tag} onClick={()=>setParam("q", tag)}>{tag}</button>)}</nav>}
      {selected.size > 0 && (
        <div className="fade-up sticky top-2 z-20 mb-3 flex items-center gap-2 rounded-full border border-line bg-bg/95 px-3 py-2 shadow-[var(--shadow-1)] backdrop-blur" role="toolbar" aria-label="Selection">
          <span className="t-small">{t("gallery.selected", { n: selected.size })}</span>
          <button className="btn btn-primary" onClick={addSelectedToBoard} disabled={busy} data-testid="gallery-add-board">
            {t("gallery.toBoard")}
          </button>
          <button className="btn btn-ghost" onClick={() => setSelected(new Set())}>
            {t("gallery.clear")}
          </button>
        </div>
      )}
      {toast && (
        <p className="t-small mb-3 text-ink-2" role="status">
          {toast}
        </p>
      )}

      {list.length === 0 ? (
        <VisualPanel seed="gallery">
          <p className="t-title">{q || kind ? "다른 조건으로 찾아보세요" : t("gallery.empty.title")}</p>
        </VisualPanel>
      ) : (
        <Masonry items={items} gap={24} targetColumn={248} />
      )}
    </div>
  );
}
