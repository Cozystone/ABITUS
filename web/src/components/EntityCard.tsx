import Link from "next/link";
import { KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { Entity } from "@/lib/db/schema";

/**
 * Archive tile. `flow` lets images keep their natural aspect ratio inside a masonry (CSS columns) layout so the
 * archive reads like a wall of things, not a grid of uniform SaaS cards.
 */
export function EntityCard({ e, compact = false, flow = false }: { e: Entity; compact?: boolean; flow?: boolean }) {
  const text = e.kind === "text" || e.kind === "note" ? ((e.attributes as { text?: string }).text ?? e.description ?? e.title) : null;
  const imgClass = flow ? "w-full object-cover" : `w-full object-cover ${compact ? "h-32" : "h-48"}`;
  const textClass = flow ? "serif bg-paper p-5 text-[17px] leading-7" : `serif overflow-hidden bg-paper p-4 text-[15px] leading-6 ${compact ? "h-32" : "h-48"}`;
  const emptyClass = flow ? "flex min-h-[120px] items-end bg-paper-3 p-4" : `flex items-end bg-paper-3 p-3 ${compact ? "h-32" : "h-48"}`;
  return (
    <Link href={`/w/entity/${e.id}`} className={`card group block overflow-hidden transition-colors hover:border-ink ${flow ? "mb-3 break-inside-avoid" : ""}`} data-testid="entity-card" data-kind={e.kind}>
      {e.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={e.coverUrl} alt={e.title} className={imgClass} loading="lazy" referrerPolicy="no-referrer" />
      ) : text ? (
        <div className={textClass}>{flow && text.length > 420 ? text.slice(0, 420) + "…" : text}</div>
      ) : (
        <div className={emptyClass}>
          <span className="serif text-2xl leading-tight text-ink-2">{e.title}</span>
        </div>
      )}
      <div className="px-3 py-2.5">
        <div className="kind" style={{ color: KIND_COLORS[e.kind] }}>
          {KIND_LABEL[e.kind]}
          {e.year ? ` · ${e.year}` : ""}
        </div>
        <div className="truncate text-sm font-medium">{e.title}</div>
        {e.subtitle && <div className="truncate text-xs text-ink-2">{e.subtitle}</div>}
      </div>
    </Link>
  );
}
