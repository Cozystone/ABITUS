"use client";

/**
 * Today — the finite set the engine composed from the person's own archive, laid out like a cover story: one lead
 * with a large picture, the rest as short entries beside it. No reasons, no labels. One-tap feedback. It ends.
 */
import Link from "next/link";
import { useState } from "react";
import { useShell, useT } from "@/components/shell/ShellContext";
import { KIND_FIELDS } from "@/lib/client";
import type { DailyItem } from "@/lib/services/daily";

function Cover({ it, className, type = 22 }: { it: DailyItem; className: string; type?: number }) {
  const e = it.entity;
  const field = KIND_FIELDS[e.kind] ?? KIND_FIELDS.object;
  if (e.coverUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={e.coverUrl} alt="" className={`${className} object-cover`} loading="lazy" referrerPolicy="no-referrer" />;
  return (
    <div className={`${className} flex items-start overflow-hidden p-3`} style={{ background: field.bg, color: field.fg }}>
      <span className="display font-bold" style={{ fontSize: type, lineHeight: 1.05, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
        {e.title}
      </span>
    </div>
  );
}

export function DailyMotive({ date, items }: { date: string; items: DailyItem[] }) {
  const { t } = useT();
  const { openPanel, bump } = useShell();
  const [done, setDone] = useState<Record<string, string>>({});

  async function feedback(it: DailyItem, action: "seen" | "like" | "skip" | "tried") {
    setDone((d) => ({ ...d, [it.slot]: action }));
    try {
      const result = await fetch("/api/daily", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, slot: it.slot, entityId: it.entity.id, action }) });
      if (result.ok && action !== "seen") bump();
    } catch {}
  }

  const actions = (it: DailyItem) => {
    const state = done[it.slot];
    return (
      <div className="mt-3 flex flex-wrap gap-1.5">
        {it.tryable ? (
          <button className="chip" aria-pressed={state === "tried"} onClick={() => feedback(it, "tried")}>
            {t("daily.tried")}
          </button>
        ) : (
          <button className="chip" aria-pressed={state === "like"} onClick={() => feedback(it, "like")}>
            {t("daily.like")}
          </button>
        )}
        <button className="chip" aria-pressed={state === "skip"} onClick={() => feedback(it, "skip")}>
          {t("daily.skip")}
        </button>
        <Link href={it.href} className="chip" onClick={() => feedback(it, "seen")}>
          {t("common.more")}
        </Link>
      </div>
    );
  };

  if (items.length === 0) return null;

  // the lead is the first slot that has a picture; if none has one, the first slot
  const lead = items.find((i) => i.entity.coverUrl) ?? items[0];
  const rest = items.filter((i) => i !== lead);

  return (
    <section className="mt-6 border-t border-ink pt-4" data-testid="daily">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="t-title">{t("daily.title")}</h2>
      </div>
      <div className="grid grid-cols-1 gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <article className="flex min-w-0 flex-col items-start gap-3" data-testid="daily-item" data-role={lead.role} data-state={done[lead.slot]}>
          <button className="relative block w-full overflow-hidden rounded-[var(--r-2)] text-left" onClick={() => openPanel(lead.entity.id)} aria-label={lead.title}>
            <Cover it={lead} className="mx-auto h-[clamp(180px,28vh,280px)] w-full !object-contain bg-surface-2" type={26} />
            {lead.other?.coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lead.other.coverUrl} alt="" className="absolute bottom-3 right-3 h-24 w-24 rounded-[var(--r-1)] border-2 border-white object-cover shadow-[var(--shadow-2)]" loading="lazy" referrerPolicy="no-referrer" />
            )}
          </button>
          <div className="flex flex-col justify-end">
            <h3 className="t-title !text-[21px] !leading-7">{lead.title}</h3>
            {lead.entity.subtitle && <p className="t-body mt-1 text-ink-2">{lead.entity.subtitle}</p>}
            {actions(lead)}
          </div>
        </article>
        <ul className="flex flex-col">
          {rest.map((it) => (
            <li key={it.slot} className="flex gap-4 border-t border-line py-4 first:border-t-0 first:pt-0 lg:first:border-t-0" data-testid="daily-item" data-role={it.role} data-state={done[it.slot]}>
              <button className="relative h-24 w-24 flex-none overflow-hidden rounded-[var(--r-1)]" onClick={() => openPanel(it.entity.id)} aria-label={it.title}>
                <Cover it={it} className="h-full w-full" type={15} />
              </button>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[17px] font-semibold leading-6 tracking-[-0.01em]">{it.title}</h3>
                {it.entity.subtitle && <p className="t-small truncate text-ink-2">{it.entity.subtitle}</p>}
                {actions(it)}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
