import Link from "next/link";
import { KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { Entity } from "@/lib/db/schema";

export function EntityCard({ e, compact = false }: { e: Entity; compact?: boolean }) {
  const text = e.kind === "text" || e.kind === "note" ? ((e.attributes as { text?: string }).text ?? e.description ?? e.title) : null;
  return (
    <Link href={`/w/entity/${e.id}`} className="card group block overflow-hidden transition-colors hover:border-ink" data-testid="entity-card" data-kind={e.kind}>
      {e.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={e.coverUrl} alt={e.title} className={`w-full object-cover ${compact ? "h-32" : "h-48"}`} loading="lazy" referrerPolicy="no-referrer" />
      ) : text ? (
        <div className={`serif overflow-hidden bg-paper p-4 text-[15px] leading-6 ${compact ? "h-32" : "h-48"}`}>{text}</div>
      ) : (
        <div className={`flex items-end bg-paper-3 p-3 ${compact ? "h-32" : "h-48"}`}>
          <span className="serif text-2xl leading-tight text-ink-2">{e.title}</span>
        </div>
      )}
      <div className="p-3">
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
