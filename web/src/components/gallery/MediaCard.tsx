"use client";

/**
 * Media cards v4 — things lie on the page without frames and are captioned like museum labels.
 *  - image / poster / sleeve: the picture itself, native ratio, caption beneath
 *  - quote: a white sheet with the line set large in serif; the caption names who said it
 *  - note / experience: a sheet with the text; the caption only says what it is and when
 *  - anything without an image: a typographic cover — a flat colour field per kind with the title set large
 * Hover reveals the two actions (select, to board). Images blur up only while they are actually loading.
 */
import { useState } from "react";
import { KIND_FIELDS } from "@/lib/client";
import { metadataText } from "@/lib/display-metadata";
import { useT } from "@/components/shell/ShellContext";
import type { Entity } from "@/lib/db/schema";

export type CardEntity = Pick<Entity, "id" | "kind" | "title" | "subtitle" | "description" | "year" | "coverUrl" | "attributes" | "tags" | "createdAt"> & { sample?: boolean };

const COVER_RATIO: Record<string, number> = { film: 1.42, video: 0.62, music: 1, album: 1, artist: 1.1, person: 1.2, place: 0.72, object: 0.9, brand: 0.7, artwork: 1.1, food: 0.8, url: 0.62, image: 0.8 };

export function isTextKind(e: Pick<CardEntity, "kind">): boolean {
  return e.kind === "text" || e.kind === "note" || e.kind === "experience";
}

/** Media aspect (height / width) known before paint: real dimensions, else a per-kind default (also for typographic covers). */
export function cardRatio(e: CardEntity): number | null {
  if (isTextKind(e)) return null;
  if (e.coverUrl && e.kind === "video") return 9 / 16;
  if (e.coverUrl && (e.kind === "music" || e.kind === "album")) return 1;
  const a = e.attributes as { width?: number; height?: number };
  if (e.coverUrl && a.width && a.height) return Math.min(1.9, Math.max(0.45, a.height / a.width));
  if (e.coverUrl) return e.kind === "film" ? 1.5 : e.kind === "music" || e.kind === "album" || e.kind === "artist" ? 1 : e.kind === "video" ? 0.5625 : 1.25;
  return COVER_RATIO[e.kind] ?? 0.9;
}

export function cardText(e: CardEntity): string | null {
  if (isTextKind(e)) return ((e.attributes as { text?: string }).text ?? e.description ?? e.title) || null;
  return null;
}

/** Landscape images earn a two-column feature slot. */
export function cardFeature(e: CardEntity): boolean {
  const r = cardRatio(e);
  return !!e.coverUrl && r != null && r <= 0.8;
}

function isQuote(e: CardEntity): boolean {
  return e.kind === "text" && !!(e.attributes as { isQuote?: boolean }).isQuote;
}

/** Height reserved under the media for the label: two lines when there is a title to show, one when the title is already on the card. */
export function captionHeight(e: CardEntity): number {
  if (isQuote(e)) return 50;
  if (isTextKind(e) || !e.coverUrl) return 30;
  return 50;
}

export function MediaCard({ e, width, selected, onOpen, onToggleSelect, onQuickSave, selectable, note }: { e: CardEntity; width: number; selected?: boolean; onOpen: () => void; onToggleSelect?: () => void; onQuickSave?: () => void; selectable?: boolean; /** why this item is shown (search, suggestions) */ note?: string }) {
  const { t, kind, locale } = useT();
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const showCover = !!e.coverUrl && failedCover !== e.coverUrl;
  const text = cardText(e);
  const ratio = cardRatio(e);
  const mediaHeight = ratio != null ? Math.round(width * ratio) : undefined;
  const quote = isQuote(e);
  const author = (e.attributes as { author?: string }).author ?? e.subtitle;
  const pending = (e.attributes as { enrichment?: string }).enrichment === "pending";
  const credit = (e.attributes as { credit?: string }).credit;
  const field = KIND_FIELDS[e.kind] ?? KIND_FIELDS.object;
  const meta = [kind(e.kind), e.year ? String(e.year) : null, pending ? t("card.identifying") : null].filter(Boolean).join(", ");
  const coverType = Math.round(Math.max(17, Math.min(28, width / 9.5)));
  const dateText = new Date(e.createdAt).toLocaleDateString(locale === "ko" ? "ko-KR" : "en-GB", { month: "long", day: "numeric" });

  return (
    <article className="group relative flex h-full flex-col" data-testid="media-card" data-kind={e.kind} data-sample={e.sample ? "true" : undefined}>
      <button className="flex min-h-0 flex-1 flex-col text-left outline-none" onClick={onOpen} aria-label={`${kind(e.kind)}: ${e.title}`}>
        {showCover ? (
          <div className={`relative w-full overflow-hidden rounded-[var(--r-2)] bg-surface-2 ${selected ? "outline outline-2 outline-offset-2 outline-accent" : ""}`} style={{ height: mediaHeight }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={e.coverUrl ?? undefined}
              alt=""
              width={width}
              height={mediaHeight}
              className="reveal h-full w-full object-cover"
              data-loaded="false"
              ref={(el) => {
                // server-rendered or cached images may have finished before hydration; never leave them blurred
                if (el && el.complete && el.naturalWidth > 0) el.dataset.loaded = "true";
              }}
              onLoad={(ev) => {
                ev.currentTarget.dataset.loaded = "true";
              }}
              onError={() => setFailedCover(e.coverUrl)}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              draggable={false}
              title={credit}
            />
            {e.kind === "video" && <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] text-white">▶</span>}
            <span className="pointer-events-none absolute inset-0 bg-black opacity-0 transition-opacity duration-150 group-hover:opacity-[0.06]" aria-hidden />
          </div>
        ) : text ? (
          <div className={`sheet relative flex w-full flex-1 flex-col p-5 ${selected ? "outline outline-2 outline-offset-2 outline-accent" : ""} ${e.kind === "experience" ? "bg-surface" : ""}`}>
            {quote ? (
              <p className="serif text-[20px] leading-[1.32] tracking-[-0.01em]" style={{ display: "-webkit-box", WebkitLineClamp: 8, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                “{text}”
              </p>
            ) : (
              <p className="serif text-[17px] leading-[1.55]" style={{ display: "-webkit-box", WebkitLineClamp: 9, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                {text}
              </p>
            )}
          </div>
        ) : (
          <div
            className={`relative flex w-full flex-col justify-between overflow-hidden rounded-[var(--r-2)] p-4 ${selected ? "outline outline-2 outline-offset-2 outline-accent" : ""}`}
            style={{ height: mediaHeight, background: field.bg, color: field.fg }}
          >
            <span className="display font-bold" style={{ fontSize: coverType, lineHeight: 1.04, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
              {e.title}
            </span>
            {(e.subtitle || e.tags.length > 0) && <span className="truncate text-[12px] leading-4 opacity-75">{metadataText(e.subtitle,locale,e.attributes.descriptionKo) || e.tags.slice(0,3).map(t=>metadataText(t,locale)).join(", ")}</span>}
          </div>
        )}
        <div className="flex-none px-0.5 pt-2">
          {(showCover || quote) && <div className="truncate text-[14px] font-semibold leading-5 tracking-[-0.01em]">{quote ? author || t("card.quote") : e.title}</div>}
          <div className="truncate text-[12px] leading-4 text-ink-3">
            {e.kind === "experience" ? `${t("card.lived")}, ${dateText}` : meta}
            {!quote && e.coverUrl && author ? ` — ${author}` : ""}
          </div>
          {note && <div className="truncate text-[12px] leading-[18px] text-accent">{note}</div>}
        </div>
      </button>
      {selectable && (
        <label className={`absolute left-2 top-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white text-[12px] text-black shadow-[var(--shadow-1)] transition-opacity duration-150 ${selected ? "opacity-100 ring-2 ring-accent" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>
          <input type="checkbox" className="sr-only" checked={!!selected} onChange={onToggleSelect} aria-label={`Select ${e.title}`} />
          {selected ? "✓" : ""}
        </label>
      )}
      {onQuickSave && !e.sample && (
        <button
          className="absolute right-2 top-2 h-7 rounded-full bg-white px-2.5 text-[12px] font-medium text-black opacity-0 shadow-[var(--shadow-1)] transition-opacity duration-150 hover:bg-accent hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
          onClick={(ev) => {
            ev.stopPropagation();
            onQuickSave();
          }}
          aria-label={t("gallery.quickSave")}
          data-testid="card-quick-save"
        >
          {t("gallery.quickSave")}
        </button>
      )}
    </article>
  );
}

/** Kept for callers that size a strip: the tallest caption. */
export const CAPTION_PX = 50;
