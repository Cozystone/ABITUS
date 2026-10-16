"use client";

/**
 * Gallery view — "What I collect." Masonry of typed media cards; search; sort; filters behind a popover; multi-select;
 * add to board; click opens the contextual panel. Shows a dismissible sample world when the archive is empty.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
function subscribeStorage(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}
import { useRouter, useSearchParams } from "next/navigation";
import { useShell } from "@/components/shell/ShellContext";
import { Masonry, estimateTextHeight, type MasonryItem } from "./Masonry";
import { MediaCard, cardRatio, cardText, CAPTION_PX, type CardEntity } from "./MediaCard";
import { SAMPLE_ENTITIES, SAMPLE_DISMISS_KEY } from "@/lib/samples";
import { ENTITY_KINDS, type EntityKind } from "@/lib/db/schema";
import { KIND_LABEL } from "@/lib/capture/classify";
import { api } from "@/lib/client";

type Sort = "newest" | "oldest" | "title" | "year";

export function Gallery({ initial, q, kind }: { initial: CardEntity[]; q?: string; kind?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const { openPanel, openCapture, revision, bump } = useShell();
  const [entities, setEntities] = useState<CardEntity[]>(initial);
  const [sort, setSort] = useState<Sort>("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(q ?? "");
  const samplesDismissed = useSyncExternalStore(subscribeStorage, () => readFlag(SAMPLE_DISMISS_KEY), () => true);
  const [samplesHiddenNow, setSamplesHiddenNow] = useState(false);
  const samplesHidden = samplesDismissed || samplesHiddenNow;
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // refetch when something was captured elsewhere in the shell
  useEffect(() => {
    if (revision === 0) return;
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (kind) p.set("kind", kind);
    api<{ entities: CardEntity[] }>(`/api/entities?${p.toString()}`).then((r) => setEntities(r.entities)).catch(() => {});
  }, [revision, q, kind]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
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

  const showSamples = entities.length === 0 && !q && !kind && !samplesHidden;
  const list = showSamples ? SAMPLE_ENTITIES : sorted;
  const kindsPresent = useMemo(() => new Set(entities.map((e) => e.kind)), [entities]);

  const items: MasonryItem[] = useMemo(
    () =>
      list.map((e) => {
        const text = cardText(e);
        return {
          id: e.id,
          ratio: cardRatio(e),
          caption: CAPTION_PX,
          estimate: (w: number) => (text ? Math.min(w * 1.2, estimateTextHeight(text, w) + (e.kind === "experience" ? 24 : 0)) : 120),
          render: (w: number) => (
            <MediaCard
              e={e}
              width={w}
              selectable={!e.sample}
              selected={selected.has(e.id)}
              onOpen={() => (e.sample ? openCapture() : openPanel(e.id))}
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
      setToast(`${selected.size} added to your board.`);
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
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-[200px] flex-1 gap-2 sm:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            setParam("q", search.trim() || null);
          }}
        >
          <input className="input h-9" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search the gallery" data-testid="gallery-search" />
        </form>
        <select className="input h-9 w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="title">Title</option>
          <option value="year">Year</option>
        </select>
        <div className="relative">
          <button className={`btn ${kind ? "border-ink" : ""}`} onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen} data-testid="gallery-filters">
            {kind ? KIND_LABEL[kind as EntityKind] : "All kinds"} ▾
          </button>
          {filtersOpen && (
            <div className="fade-up absolute right-0 z-20 mt-1 w-56 rounded-[var(--r-2)] border border-line bg-bg p-2 shadow-[var(--shadow-2)]" role="menu">
              <button className={`block w-full rounded px-2 py-1.5 text-left text-[13px] hover:bg-surface ${!kind ? "font-medium" : ""}`} onClick={() => { setFiltersOpen(false); setParam("kind", null); }} role="menuitem">
                All kinds
              </button>
              {ENTITY_KINDS.filter((k) => kindsPresent.has(k) || k === kind).map((k) => (
                <button key={k} className={`block w-full rounded px-2 py-1.5 text-left text-[13px] hover:bg-surface ${kind === k ? "font-medium" : ""}`} onClick={() => { setFiltersOpen(false); setParam("kind", k); }} role="menuitem">
                  {KIND_LABEL[k]}
                </button>
              ))}
            </div>
          )}
        </div>
        {(q || kind) && (
          <button className="btn btn-ghost" onClick={() => router.push("/w/world?view=gallery")}>
            Clear
          </button>
        )}
        <span className="label ml-auto" data-testid="gallery-count">
          {showSamples ? "sample world" : `${entities.length} item${entities.length === 1 ? "" : "s"}`}
        </span>
      </div>

      {selected.size > 0 && (
        <div className="fade-up sticky top-2 z-20 mb-3 flex items-center gap-2 rounded-[var(--r-2)] border border-line bg-bg/95 px-3 py-2 shadow-[var(--shadow-1)] backdrop-blur" role="toolbar" aria-label="Selection">
          <span className="t-small">{selected.size} selected</span>
          <button className="btn btn-primary" onClick={addSelectedToBoard} disabled={busy} data-testid="gallery-add-board">
            Add to board
          </button>
          <button className="btn btn-ghost" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}
      {toast && (
        <p className="t-small mb-3 text-ink-2" role="status">
          {toast}
        </p>
      )}

      {showSamples && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[var(--r-2)] border border-dashed border-line p-4" data-testid="sample-banner">
          <div className="min-w-[240px] flex-1">
            <p className="t-h">This is what a world looks like.</p>
            <p className="t-small mt-1 text-ink-2">A sample mix of a quote, a film, a record, a place, an object, a morning. Yours starts with the first thing you capture; the samples disappear then, or whenever you like.</p>
          </div>
          <button className="btn btn-primary" onClick={() => openCapture()} data-testid="sample-capture">
            Capture your first thing
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => {
              try {
                localStorage.setItem(SAMPLE_DISMISS_KEY, "1");
              } catch {}
              setSamplesHiddenNow(true);
            }}
            data-testid="sample-dismiss"
          >
            Hide samples
          </button>
        </div>
      )}

      {list.length === 0 ? (
        <div className="py-20 text-center">
          <p className="t-title">{q || kind ? "Nothing matches." : "Your world is empty."}</p>
          <p className="t-small mt-2 text-ink-2">{q || kind ? "Try another word or kind." : "Capture a link, a photo, a line, a film, a track."}</p>
          {!q && !kind && (
            <button className="btn btn-primary mt-4" onClick={() => openCapture()}>
              Capture
            </button>
          )}
        </div>
      ) : (
        <Masonry items={items} />
      )}
    </div>
  );
}
