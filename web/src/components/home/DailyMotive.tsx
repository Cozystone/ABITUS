"use client";

/** Daily MOTIVE — four finite slots from the user's own archive, with one-tap feedback. It ends; no feed. */
import Link from "next/link";
import { useState } from "react";
import { useShell, useT } from "@/components/shell/ShellContext";
import { KIND_COLORS } from "@/lib/client";
import type { DailyItem } from "@/lib/services/daily";
import type { Key } from "@/lib/i18n";

export function DailyMotive({ date, items }: { date: string; items: DailyItem[] }) {
  const { t, kind } = useT();
  const { openPanel } = useShell();
  const [done, setDone] = useState<Record<string, string>>({});

  async function feedback(it: DailyItem, action: "seen" | "like" | "skip" | "tried") {
    setDone((d) => ({ ...d, [it.slot]: action }));
    try {
      await fetch("/api/daily", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, slot: it.slot, entityId: it.entity?.id ?? null, recommendationId: it.recommendationId ?? null, action }) });
    } catch {}
  }

  return (
    <section className="mt-10" data-testid="daily">
      <div className="mb-3 flex items-baseline justify-between">
        <div>
          <p className="eyebrow">{date}</p>
          <h2 className="t-title">{t("daily.title")}</h2>
        </div>
        <p className="t-small hidden text-ink-3 md:block">{t("daily.lead")}</p>
      </div>
      {items.length === 0 ? (
        <p className="card t-small p-4 text-ink-2">{t("daily.empty")}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {items.map((it) => {
            const e = it.entity;
            const label = t(`daily.${it.slot}` as Key);
            const state = done[it.slot];
            return (
              <li key={it.slot} className="card flex flex-col overflow-hidden" data-testid={`daily-${it.slot}`} data-state={state}>
                <div className="relative h-40 w-full bg-surface-2">
                  {e?.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="flex h-full items-end p-4" style={{ background: `linear-gradient(165deg, ${KIND_COLORS[e?.kind ?? "object"]}33, transparent 70%)` }}>
                      <span className="t-title leading-tight">{it.title}</span>
                    </div>
                  )}
                  {it.other?.coverUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={it.other.coverUrl} alt="" className="absolute bottom-2 right-2 h-16 w-16 rounded-[var(--r-1)] border-2 border-bg object-cover shadow-[var(--shadow-1)]" loading="lazy" referrerPolicy="no-referrer" />
                  )}
                  <span className="absolute left-3 top-3 rounded-full bg-bg/90 px-2 py-0.5 text-[11px] font-semibold text-accent">{label}</span>
                </div>
                <div className="flex flex-1 flex-col p-3.5">
                  {e && (
                    <div className="kind" style={{ color: KIND_COLORS[e.kind] }}>
                      {kind(e.kind)}
                      {e.year ? ` · ${e.year}` : ""}
                    </div>
                  )}
                  <button className="mt-0.5 truncate text-left text-[15px] font-semibold leading-5 hover:underline" onClick={() => (e ? openPanel(e.id) : undefined)}>
                    {it.title}
                  </button>
                  <p className="t-small mt-1 text-ink-2">{it.reason}</p>
                  <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                    {it.slot === "try" ? (
                      <button className="chip h-8" aria-pressed={state === "tried"} onClick={() => feedback(it, "tried")}>
                        {t("daily.tried")}
                      </button>
                    ) : (
                      <button className="chip h-8" aria-pressed={state === "like"} onClick={() => feedback(it, "like")}>
                        {t("daily.like")}
                      </button>
                    )}
                    <button className="chip h-8" aria-pressed={state === "skip"} onClick={() => feedback(it, "skip")}>
                      {t("daily.skip")}
                    </button>
                    <Link href={it.href} className="chip h-8 ml-auto" onClick={() => feedback(it, "seen")}>
                      →
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
