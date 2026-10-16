"use client";

/**
 * Media cards v3 — one archive, many kinds, each with its own composition: images at native ratio, records square,
 * posters 2:3, quotes as typography with an accent rule, experiences as dated entries, objects/places with a tinted
 * field and big type when no image exists. Hover reveals quick actions (open, to board). Blur-up respects reduced motion.
 */
import { useState } from "react";
import { KIND_COLORS } from "@/lib/client";
import { useT } from "@/components/shell/ShellContext";
import type { Entity } from "@/lib/db/schema";

export type CardEntity = Pick<Entity, "id" | "kind" | "title" | "subtitle" | "description" | "year" | "coverUrl" | "attributes" | "tags" | "createdAt"> & { sample?: boolean };

/** Media aspect (height/width) used by the masonry before the image loads. */
export function cardRatio(e: CardEntity): number | null {
  const a = e.attributes as { width?: number; height?: number };
  if (e.coverUrl && a.width && a.height) return a.height / a.width;
  switch (e.kind) {
    case "film":
      return e.coverUrl ? 1.5 : null;
    case "music":
    case "album":
    case "artist":
      return e.coverUrl ? 1 : null;
    case "video":
      return 0.5625;
    case "text":
    case "note":
    case "experience":
      return null;
    default:
      return e.coverUrl ? 1.25 : null;
  }
}

export function cardText(e: CardEntity): string | null {
  if (e.kind === "text" || e.kind === "note" || e.kind === "experience") return ((e.attributes as { text?: string }).text ?? e.description ?? e.title) || null;
  return null;
}

/** Landscape images and wide covers earn a two-column feature slot. */
export function cardFeature(e: CardEntity): boolean {
  const r = cardRatio(e);
  return !!e.coverUrl && r != null && r <= 0.8;
}

export const CAPTION_PX = 60;

export function MediaCard({ e, width, selected, onOpen, onToggleSelect, onQuickSave, selectable }: { e: CardEntity; width: number; selected?: boolean; onOpen: () => void; onToggleSelect?: () => void; onQuickSave?: () => void; selectable?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const { t, kind, locale } = useT();
  const text = cardText(e);
  const ratio = cardRatio(e);
  const mediaHeight = ratio != null ? Math.round(width * ratio) : undefined;
  const author = (e.attributes as { author?: string }).author ?? e.subtitle;
  const isQuote = e.kind === "text" && (e.attributes as { isQuote?: boolean }).isQuote;
  const pending = (e.attributes as { enrichment?: string }).enrichment === "pending";
  const credit = (e.attributes as { credit?: string }).credit;
  const big = width > 360;

  return (
    <article
      className={`card group relative flex h-full flex-col overflow-hidden transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-2)] ${selected ? "border-accent outline outline-2 outline-accent" : ""}`}
      style={{ transitionTimingFunction: "var(--ease)" }}
      data-testid="media-card"
      data-kind={e.kind}
      data-sample={e.sample ? "true" : undefined}
    >
      <button className="flex min-h-0 flex-1 flex-col text-left outline-none focus-visible:outline-2 focus-visible:outline-focus" onClick={onOpen} aria-label={`${kind(e.kind)}: ${e.title}`}>
        {e.coverUrl ? (
          <div className="relative w-full overflow-hidden bg-surface-2" style={{ height: mediaHeight }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={e.coverUrl} alt="" width={width} height={mediaHeight} className="reveal h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" data-loaded={loaded ? "true" : "false"} onLoad={() => setLoaded(true)} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} title={credit} />
            {e.kind === "video" && <span className="absolute left-2 top-2 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] text-white">▶</span>}
            {e.kind === "music" && <span className="absolute bottom-2 left-2 rounded-full bg-ink/75 px-2 py-0.5 text-[11px] text-white">♪</span>}
            {big && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4 text-white">
                <div className="text-[11px] uppercase tracking-[0.12em] opacity-90">{kind(e.kind)}{e.year ? ` · ${e.year}` : ""}</div>
                <div className="t-title text-white">{e.title}</div>
              </div>
            )}
          </div>
        ) : text ? (
          <div className={`relative flex w-full flex-1 flex-col justify-between p-5 ${e.kind === "experience" ? "bg-surface-2" : isQuote ? "bg-bg" : "bg-surface"}`}>
            {isQuote && <span className="mb-3 block h-[3px] w-8 bg-accent" aria-hidden />}
            <p className={`${isQuote ? "serif text-[22px] leading-[1.3]" : "serif text-[17px] leading-[1.5]"} ${isQuote ? "italic" : ""}`} style={{ display: "-webkit-box", WebkitLineClamp: 9, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {isQuote ? `“${text}”` : text}
            </p>
            {e.kind === "experience" && (
              <span className="label mt-3">
                {t("card.lived")} · {new Date(e.createdAt).toLocaleDateString(locale === "ko" ? "ko-KR" : "en-GB")}
              </span>
            )}
          </div>
        ) : (
          <div className="relative flex w-full flex-1 flex-col justify-end p-5" style={{ minHeight: 150, background: `linear-gradient(165deg, ${KIND_COLORS[e.kind]}33, ${KIND_COLORS[e.kind]}0d 60%, transparent)` }}>
            <span className="absolute right-4 top-4 text-[40px] font-bold leading-none" style={{ color: `${KIND_COLORS[e.kind]}55` }} aria-hidden>
              {e.title.slice(0, 1).toUpperCase()}
            </span>
            <span className="t-title leading-tight text-ink">{e.title}</span>
            {e.subtitle && <span className="t-small mt-1 text-ink-2">{e.subtitle}</span>}
          </div>
        )}
        <div className="flex-none px-3.5 py-3">
          <div className="kind" style={{ color: KIND_COLORS[e.kind] }}>
            {kind(e.kind)}
            {e.year ? ` · ${e.year}` : ""}
            {e.sample ? ` · ${t("card.sample")}` : ""}
            {pending ? ` · ${t("card.identifying")}` : ""}
          </div>
          {(e.coverUrl || text) && <div className="truncate text-[15px] font-semibold leading-5 tracking-[-0.01em]">{text && isQuote ? author || t("card.quote") : e.title}</div>}
          {!isQuote && author && (e.coverUrl || text) && <div className="truncate text-[12px] leading-4 text-ink-2">{author}</div>}
          {!e.coverUrl && !text && e.tags.length > 0 && <div className="truncate text-[12px] leading-4 text-ink-2">{e.tags.slice(0, 3).join(" · ")}</div>}
        </div>
      </button>
      {selectable && (
        <label className={`absolute left-2 top-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border bg-bg/90 text-[12px] transition-opacity duration-150 ${selected ? "border-accent opacity-100" : "border-line opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
          <input type="checkbox" className="sr-only" checked={!!selected} onChange={onToggleSelect} aria-label={`Select ${e.title}`} />
          {selected ? "✓" : ""}
        </label>
      )}
      {onQuickSave && !e.sample && (
        <button
          className="absolute right-2 top-2 h-7 rounded-full bg-bg/90 px-2.5 text-[12px] font-medium opacity-0 shadow-[var(--shadow-1)] transition-opacity duration-150 hover:bg-accent hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
          onClick={(ev) => {
            ev.stopPropagation();
            onQuickSave();
          }}
          aria-label={t("gallery.quickSave")}
          data-testid="card-quick-save"
        >
          + {t("gallery.quickSave")}
        </button>
      )}
    </article>
  );
}
