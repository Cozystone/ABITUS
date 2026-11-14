"use client";

/**
 * Masonry — independent implementation of the mechanism observed on Pinterest
 * (research/rea/visual-discovery/masonry-and-media-cards.md): constant column width derived from the container,
 * shortest-column placement, absolute transform positioning, heights known before paint (from aspect ratios), so
 * nothing reflows when images load. Keeps list semantics for assistive tech.
 *
 * v3 adds editorial rhythm: an item flagged `feature` spans two columns when there are ≥ 3 columns, so a wall of
 * same-width cards gets occasional large images (Warhol-capsule asymmetry, not a grid of thumbnails).
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

export interface MasonryItem {
  id: string;
  /** height / width of the media part (1 = square); null → auto (text) estimated by `estimate` */
  ratio: number | null;
  /** extra height below the media (caption), px */
  caption: number;
  /** estimated text height for ratio-less items at a given width */
  estimate?: (width: number) => number;
  /** span two columns when the layout has room */
  feature?: boolean;
  render: (width: number, span: number) => ReactNode;
}

export function Masonry({ items, targetColumn = 260, gap = 16, minColumns = 2 }: { items: MasonryItem[]; targetColumn?: number; gap?: number; minColumns?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    if (!width) return { cols: 0, colWidth: 0, height: 0, placed: [] as { id: string; x: number; y: number; w: number; h: number; span: number }[] };
    const cols = Math.max(minColumns, Math.min(8, Math.round((width + gap) / (targetColumn + gap))));
    const colWidth = (width - gap * (cols - 1)) / cols;
    const heights = new Array(cols).fill(0) as number[];
    const placed = items.map((it) => {
      let span = it.feature && cols >= 3 ? 2 : 1;
      // a feature spans only a pair of columns that are level with each other and near the top of the wall;
      // anything else would leave a hole under the shorter one
      let best = 0;
      let bestTop = Infinity;
      if (span === 2) {
        const floor = Math.min(...heights);
        for (let c = 0; c <= cols - 2; c++) {
          const top = Math.max(heights[c], heights[c + 1]);
          const level = Math.abs(heights[c] - heights[c + 1]) < 28;
          if (level && top - floor < colWidth * 0.9 && top < bestTop - 0.5) {
            bestTop = top;
            best = c;
          }
        }
        if (bestTop === Infinity) span = 1;
      }
      const w = colWidth * span + gap * (span - 1);
      const media = it.ratio != null ? w * it.ratio : (it.estimate?.(w) ?? w * 0.75);
      const h = Math.round(media + it.caption);
      if (span === 1) {
        for (let c = 0; c < cols; c++)
          if (heights[c] < bestTop - 0.5) {
            bestTop = heights[c];
            best = c;
          }
      }
      const y = bestTop;
      for (let c = best; c < best + span; c++) heights[c] = y + h + gap;
      return { id: it.id, x: Math.round(best * (colWidth + gap)), y: Math.round(y), w: Math.round(w), h, span };
    });
    return { cols, colWidth, height: Math.max(0, Math.max(...heights, 0) - gap), placed };
  }, [items, width, gap, targetColumn, minColumns]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const ready = width > 0;

  return (
    <div ref={ref} className="relative w-full" style={{ height: layout.height || undefined }} role="list" data-testid="masonry" data-columns={layout.cols}>
      {ready &&
        layout.placed.map((p) => (
          <div key={p.id} role="listitem" className="absolute top-0 left-0" style={{ transform: `translate(${p.x}px, ${p.y}px)`, width: p.w, height: p.h, transition: "transform var(--t-2) var(--ease)" }} data-testid="masonry-item" data-span={p.span}>
            {byId.get(p.id)!.render(p.w, p.span)}
          </div>
        ))}
    </div>
  );
}

/**
 * Estimate the height a block of text needs at a given width. Hangul, kana and CJK ideographs are a full em wide;
 * Latin text in the serif averages about 0.46 em — counting them the same left tall empty sheets under short lines.
 */
export function estimateTextHeight(text: string, width: number, fontPx = 17, linePx = 27, padding = 44, maxLines = 9): number {
  const avail = Math.max(60, width - padding);
  let lines = 0;
  for (const para of text.split(/\r?\n/)) {
    let em = 0;
    for (const ch of para) em += /[ᄀ-ᇿ⺀-鿿가-힯＀-￯]/.test(ch) ? 1 : ch === " " ? 0.28 : 0.47;
    lines += Math.max(1, Math.ceil((em * fontPx * 1.04) / avail));
  }
  return Math.min(maxLines, lines) * linePx + padding;
}
