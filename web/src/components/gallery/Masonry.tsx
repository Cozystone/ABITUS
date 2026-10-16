"use client";

/**
 * Masonry — independent implementation of the mechanism observed on Pinterest
 * (research/rea/visual-discovery/masonry-and-media-cards.md): constant column width derived from the container,
 * shortest-column placement, absolute transform positioning, heights known before paint (from aspect ratios), so
 * nothing reflows when images load. Keeps list semantics for assistive tech.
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
  render: (width: number) => ReactNode;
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
    if (!width) return { cols: 0, colWidth: 0, height: 0, placed: [] as { id: string; x: number; y: number; w: number; h: number }[] };
    const cols = Math.max(minColumns, Math.min(8, Math.round((width + gap) / (targetColumn + gap))));
    const colWidth = (width - gap * (cols - 1)) / cols;
    const heights = new Array(cols).fill(0) as number[];
    const placed = items.map((it) => {
      const media = it.ratio != null ? colWidth * it.ratio : (it.estimate?.(colWidth) ?? colWidth * 0.75);
      const h = Math.round(media + it.caption);
      let c = 0;
      for (let i = 1; i < cols; i++) if (heights[i] < heights[c] - 0.5) c = i;
      const y = heights[c];
      heights[c] = y + h + gap;
      return { id: it.id, x: Math.round(c * (colWidth + gap)), y: Math.round(y), w: Math.round(colWidth), h };
    });
    return { cols, colWidth, height: Math.max(0, Math.max(...heights, 0) - gap), placed };
  }, [items, width, gap, targetColumn, minColumns]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const ready = width > 0;

  return (
    <div ref={ref} className="relative w-full" style={{ height: layout.height || undefined }} role="list" data-testid="masonry" data-columns={layout.cols}>
      {ready &&
        layout.placed.map((p) => (
          <div key={p.id} role="listitem" className="absolute top-0 left-0" style={{ transform: `translate(${p.x}px, ${p.y}px)`, width: p.w, height: p.h, transition: "transform var(--t-2) var(--ease)" }} data-testid="masonry-item">
            {byId.get(p.id)!.render(p.w)}
          </div>
        ))}
    </div>
  );
}

/** Estimate the height a block of text needs at a given width (14px/20px body, generous padding). */
export function estimateTextHeight(text: string, width: number, fontPx = 15, linePx = 24, padding = 40, maxLines = 12): number {
  const charsPerLine = Math.max(14, Math.floor((width - padding) / (fontPx * 0.52)));
  const lines = Math.min(maxLines, Math.max(2, Math.ceil(text.length / charsPerLine) + (text.match(/\n/g)?.length ?? 0)));
  return lines * linePx + padding;
}
