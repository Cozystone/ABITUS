"use client";

/**
 * Daily ABITUS — today's finite set from the user's own archive, laid out like a cover story: one lead with a large
 * picture, the rest as short entries beside it. One-tap feedback. It ends; no feed.
 */
import Link from "next/link";
import { useState } from "react";
import { useShell, useT } from "@/components/shell/ShellContext";
import { KIND_FIELDS } from "@/lib/client";
import type { DailyItem } from "@/lib/services/daily";
import type { Key } from "@/lib/i18n";

function Cover({ it, className, type = 22 }: { it: DailyItem; className: string; type?: number }) {
  const e = it.entity;
  const field = KIND_FIELDS[e?.kind ?? "object"] ?? KIND_FIELDS.object;
  if (e?.coverUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={e.coverUrl} alt="" className={`${className} object-cover`} loading="lazy" referrerPolicy="no-referrer" />;
  return (
    <div className={`${className} flex items-start overflow-hidden p-3`} style={{ background: field.bg, color: field.fg }}>
      <span className="display font-bold" style={{ fontSize: type, lineHeight: 1.05, display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
        {e?.title ?? it.title}
      </span>
    </div>
  );
}

export function DailyMotive({ date, items }: { date: string; items: DailyItem[] }) {
  const { t } = useT();
  const { openPanel } = useShell();
  const [done, setDone] = useState<Record<string, string>>({});

  async function feedback(it: DailyItem, action: "seen" | "like" | "skip" | "tried") {
    setDone((d) => ({ ...d, [it.slot]: action }));
    try {
      await fetch("/api/daily", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, slot: it.slot, entityId: it.entity?.id ?? null, recommendationId: it.recommendationId ?? null, action }) });
    } catch {}
  }

  const actions = (it: DailyItem) => {
    const state = done[it.slot];
    return (
      <div className="mt-3 flex flex-wrap gap-1.5">
        {it.slot === "try" ? (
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

  if (items.length === 0)
    return (
      <section className="mt-10 border-t border-line pt-5" data-testid="daily">
        <h2 className="t-title">{t("daily.title")}</h2>
        <p className="t-body mt-2 max-w-xl text-ink-2">{t("daily.empty")}</p>
      </section>
    );

  // the lead is the first slot that has a picture; if none has one, the first slot
  const lead = items.find((i) => i.entity?.coverUrl) ?? items[0];
  const rest = items.filter((i) => i !== lead);

  return (
    <section className="mt-10 border-t border-ink pt-4" data-testid="daily">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="t-title">{t("daily.title")}</h2>
      </div>
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <article className="grid gap-5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]" data-testid={`daily-${lead.slot}`} data-state={done[lead.slot]}>
          <button className="relative block overflow-hidden rounded-[var(--r-2)] text-left" onClick={() => lead.entity && openPanel(lead.entity.id)} aria-label={lead.title}>
            <Cover it={lead} className="aspect-square w-full sm:aspect-auto sm:h-full sm:max-h-[420px] sm:min-h-[300px]" type={26} />
            {lead.other?.coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={lead.other.coverUrl} alt="" className="absolute bottom-3 right-3 h-24 w-24 rounded-[var(--r-1)] border-2 border-white object-cover shadow-[var(--shadow-2)]" loading="lazy" referrerPolicy="no-referrer" />
            )}
          </button>
          <div className="flex flex-col justify-end">
            <p className="eyebrow">{t(`daily.${lead.slot}` as Key)}</p>
            <h3 className="t-title mt-2 !text-[26px] !leading-8">{lead.title}</h3>
            <p className="t-body mt-3 text-ink-2">{lead.reason}</p>
            {actions(lead)}
          </div>
        </article>
        <ul className="flex flex-col">
          {rest.map((it) => (
            <li key={it.slot} className="flex gap-4 border-t border-line py-4 first:border-t-0 first:pt-0 lg:first:border-t-0" data-testid={`daily-${it.slot}`} data-state={done[it.slot]}>
              <button className="relative h-24 w-24 flex-none overflow-hidden rounded-[var(--r-1)]" onClick={() => it.entity && openPanel(it.entity.id)} aria-label={it.title}>
                <Cover it={it} className="h-full w-full" type={15} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="eyebrow">{t(`daily.${it.slot}` as Key)}</p>
                <h3 className="mt-0.5 truncate text-[17px] font-semibold leading-6 tracking-[-0.01em]">{it.title}</h3>
                <p className="t-small text-ink-2" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                  {it.reason}
                </p>
                {actions(it)}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
