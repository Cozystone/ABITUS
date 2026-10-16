"use client";

/**
 * Media cards — one archive, many kinds. Each kind has its own composition so a record, a film, a quote, a place and a
 * photo read differently at a glance (docs/DESIGN-SYSTEM.md). Images reveal with a blur-up that respects reduced motion.
 */
import { useState } from "react";
import { KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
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

export const CAPTION_PX = 58;

export function MediaCard({ e, width, selected, onOpen, onToggleSelect, selectable }: { e: CardEntity; width: number; selected?: boolean; onOpen: () => void; onToggleSelect?: () => void; selectable?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const text = cardText(e);
  const ratio = cardRatio(e);
  const mediaHeight = ratio != null ? Math.round(width * ratio) : undefined;
  const author = (e.attributes as { author?: string }).author ?? e.subtitle;
  const isQuote = e.kind === "text" && (e.attributes as { isQuote?: boolean }).isQuote;

  return (
    <article
      className={`lift card group relative flex h-full flex-col overflow-hidden ${selected ? "border-accent outline outline-2 outline-accent" : ""}`}
      data-testid="media-card"
      data-kind={e.kind}
      data-sample={e.sample ? "true" : undefined}
    >
      <button className="flex min-h-0 flex-1 flex-col text-left outline-none focus-visible:outline-2 focus-visible:outline-focus" onClick={onOpen} aria-label={`${KIND_LABEL[e.kind]}: ${e.title}`}>
        {e.coverUrl ? (
          <div className="relative w-full overflow-hidden bg-surface-2" style={{ height: mediaHeight }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={e.coverUrl} alt="" width={width} height={mediaHeight} className="reveal h-full w-full object-cover" data-loaded={loaded ? "true" : "false"} onLoad={() => setLoaded(true)} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />
            {e.kind === "video" && <span className="absolute left-2 top-2 rounded bg-ink/70 px-1.5 py-0.5 text-[11px] text-white">▶ video</span>}
            {e.kind === "music" && <span className="absolute bottom-2 left-2 rounded bg-ink/70 px-1.5 py-0.5 text-[11px] text-white">♪</span>}
          </div>
        ) : text ? (
          <div className={`flex w-full flex-1 flex-col justify-between p-5 ${e.kind === "experience" ? "bg-surface-2" : "bg-bg"}`}>
            <p className={`serif text-[17px] leading-6 ${isQuote ? "italic" : ""}`} style={{ display: "-webkit-box", WebkitLineClamp: 10, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {isQuote ? `“${text}”` : text}
            </p>
            {e.kind === "experience" && <span className="label mt-3">lived · {new Date(e.createdAt).toLocaleDateString()}</span>}
          </div>
        ) : (
          <div className="flex w-full flex-1 items-end p-4" style={{ minHeight: 120, background: `linear-gradient(160deg, ${KIND_COLORS[e.kind]}22, transparent 70%)` }}>
            <span className="t-title text-ink-2">{e.title}</span>
          </div>
        )}
        <div className="flex-none px-3 py-2.5">
          <div className="kind" style={{ color: KIND_COLORS[e.kind] }}>
            {KIND_LABEL[e.kind]}
            {e.year ? ` · ${e.year}` : ""}
            {e.sample ? " · sample" : ""}
          </div>
          <div className="truncate text-[14px] font-medium leading-5">{text && isQuote ? author || "Quote" : e.title}</div>
          {!isQuote && author && <div className="truncate text-[12px] leading-4 text-ink-2">{author}</div>}
        </div>
      </button>
      {selectable && (
        <label className={`absolute left-2 top-2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border bg-bg/90 text-[12px] transition-opacity duration-150 ${selected ? "border-accent opacity-100" : "border-line opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
          <input type="checkbox" className="sr-only" checked={!!selected} onChange={onToggleSelect} aria-label={`Select ${e.title}`} />
          {selected ? "✓" : ""}
        </label>
      )}
    </article>
  );
}
