import Link from "next/link";
import { InsightsPanel } from "@/components/InsightsPanel";
import { kindLabel, t, type Locale } from "@/lib/i18n";
import type { dashboardStats } from "@/lib/services/workspace";
import { RecentStrip } from "./RecentStrip";

type Stats = Awaited<ReturnType<typeof dashboardStats>>;

/**
 * Insights — "What I am discovering about myself." Reads like a page of a magazine about the user's own archive:
 * one sentence, the things themselves, what grew, what recurs, interpretations with feedback, what was lived.
 * Built only from the user's rows. No scores, no types.
 */
export function InsightsView({ stats, ai, titles, locale }: { stats: Stats; ai: { text: { provider: string; model: string }; embeddings: { provider: string; model: string } }; titles: Record<string, string>; locale: Locale }) {
  const ko = locale === "ko";
  const total = stats.kinds.reduce((a, k) => a + k.n, 0);
  const layerCount = (layer: string, status?: string) => stats.layers.filter((l) => l.layer === layer && (!status || l.status === status)).reduce((a, l) => a + l.n, 0);
  const topKinds = [...stats.kinds].sort((a, b) => b.n - a.n).slice(0, 6);
  const kindLine = topKinds
    .slice(0, 5)
    .map((k) => (ko ? `${kindLabel("ko", k.kind)} ${k.n}` : `${k.n} ${kindLabel("en", k.kind).toLowerCase()}${k.n > 1 ? "s" : ""}`))
    .join(", ");
  const weeks = stats.weekly;
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n));
  const maxKind = Math.max(1, ...topKinds.map((k) => k.n));
  const proposed = layerCount("interpretation", "proposed");
  const withCover = stats.recent.filter((e) => e.coverUrl).slice(0, 6);

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 md:px-8" data-testid="insights-view">
      <section className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center">
        <div>
          <p className="t-display">{total === 0 ? (ko ? "아직 읽을 것이 없어요." : "Nothing to read yet.") : t(locale, "insights.summary", { things: total, facts: layerCount("world"), links: layerCount("personal") })}</p>
          {total > 0 && <p className="t-body mt-3 text-ink-2">{kindLine}</p>}
        </div>
        {withCover.length > 0 && (
          <div className="flex h-[210px] gap-1.5 overflow-hidden rounded-[var(--r-2)]" aria-hidden>
            {withCover.map((e, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={e.id} src={e.coverUrl!} alt="" className="h-full min-w-0 object-cover" style={{ flex: i === 0 ? 2.2 : 1 }} loading="lazy" referrerPolicy="no-referrer" />
            ))}
          </div>
        )}
      </section>

      <section className="mt-12 grid gap-x-10 gap-y-8 border-t border-line pt-4 md:grid-cols-3">
        <div>
          <h2 className="t-h">{t(locale, "insights.growing")}</h2>
          <ul className="mt-3 space-y-2">
            {topKinds.map((k) => (
              <li key={k.kind}>
                <Link href={`/w/world?view=gallery&kind=${k.kind}`} className="group flex items-center gap-3">
                  <span className="t-body w-16 flex-none group-hover:underline">{kindLabel(locale, k.kind)}</span>
                  <span className="h-2 rounded-full bg-ink" style={{ width: `${Math.max(4, (k.n / maxKind) * 62)}%` }} aria-hidden />
                  <span className="t-small text-ink-3">{k.n}</span>
                </Link>
              </li>
            ))}
            {topKinds.length === 0 && <li className="t-small text-ink-3">{ko ? "아직 없어요" : "Nothing yet"}</li>}
          </ul>
        </div>
        <div>
          <h2 className="t-h">{t(locale, "insights.change")}</h2>
          <div className="mt-3 flex h-24 items-end gap-1.5" aria-label={t(locale, "insights.change.aria")}>
            {weeks.length === 0 && <span className="t-small text-ink-3">{t(locale, "insights.noWeeks")}</span>}
            {weeks.map((w) => (
              <div key={w.week} className="max-w-8 flex-1 rounded-t-[3px] bg-ink" style={{ height: `${Math.max(6, (w.n / maxWeek) * 100)}%` }} title={`${w.week}: ${w.n}`} />
            ))}
          </div>
          <p className="t-micro mt-2 text-ink-3">{weeks.length ? (weeks.length === 1 ? weeks[0].week : `${weeks[0].week} – ${weeks[weeks.length - 1].week}`) : ""}</p>
        </div>
        <div>
          <h2 className="t-h">{t(locale, "insights.words")}</h2>
          <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
            {stats.topTags.slice(0, 14).map((x, i) => (
              <Link key={x.tag} href={`/w/world?view=gallery&q=${encodeURIComponent(x.tag)}`} className={`hover:underline ${i < 3 ? "display text-[22px] font-semibold leading-7" : i < 7 ? "text-[16px] font-medium leading-7" : "t-small leading-7 text-ink-2"}`}>
                {x.tag}
              </Link>
            ))}
            {stats.topTags.length === 0 && <span className="t-small text-ink-3">{ko ? "아직 없어요" : "Nothing yet"}</span>}
          </p>
        </div>
      </section>

      {stats.recent.length > 0 && (
        <section className="mt-12 border-t border-line pt-4">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="t-title">{t(locale, "insights.lately")}</h2>
            <Link href="/w/world?view=gallery" className="t-small text-ink-2 underline-offset-4 hover:text-ink hover:underline">
              {t(locale, "view.gallery")}
            </Link>
          </div>
          <RecentStrip entities={stats.recent} />
        </section>
      )}

      <section className="mt-12">
        <InsightsPanel key={stats.hypotheses.map((h) => h.id + h.status).join("|")} initial={stats.hypotheses} titles={titles} ai={ai} />
      </section>

      <section className="mt-12 grid gap-x-10 gap-y-8 border-t border-line pt-4 md:grid-cols-2">
        <div>
          <h2 className="t-title">{t(locale, "insights.lived")}</h2>
          <ul className="mt-4 space-y-4">
            {stats.experiences.length === 0 && <li className="t-body text-ink-3">{ko ? "아직 없어요" : "Nothing yet"}</li>}
            {stats.experiences.map((x) => (
              <li key={x.id}>
                <p className="label">
                  {new Date(x.happenedAt).toLocaleDateString(ko ? "ko-KR" : "en-GB", { year: "numeric", month: "long", day: "numeric" })}
                  {x.entityId && titles[x.entityId] && (
                    <>
                      {", "}
                      <Link href={`/w/entity/${x.entityId}`} className="text-ink hover:underline">
                        {titles[x.entityId]}
                      </Link>
                    </>
                  )}
                </p>
                <p className="serif mt-1 text-[18px] leading-[1.5]">{x.note}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="t-title">{t(locale, "insights.threads")}</h2>
          <p className="t-body mt-4 text-ink-2">
            {proposed > 0 ? (
              ko ? (
                <>
                  관계 후보 {proposed}개가 <Link href="/w/world?view=constellation" className="text-ink underline underline-offset-4">별자리</Link>에서 판단을 기다려요. 맞다고 느껴지는 것만 받아들이면 돼요.
                </>
              ) : (
                <>
                  {proposed} connection candidate{proposed === 1 ? "" : "s"} wait for your judgement in the <Link href="/w/world?view=constellation" className="text-ink underline underline-offset-4">Constellation</Link>. Accept what rings true; reject the rest.
                </>
              )
            ) : ko ? (
              <>
                열린 후보가 없어요. 몇 가지를 더 담고, <Link href="/w/world?view=constellation" className="text-ink underline underline-offset-4">별자리</Link>에서 “관계 후보 찾기”를 눌러보세요.
              </>
            ) : (
              <>
                No open candidates. Add a few more things, then press “Find relation candidates” in the <Link href="/w/world?view=constellation" className="text-ink underline underline-offset-4">Constellation</Link>.
              </>
            )}
          </p>
          <p className="t-small mt-4 text-ink-3">
            {t(locale, "insights.runsOn")} {ai.text.provider === "none" ? (ko ? "규칙만" : "rules only") : `${ai.text.provider} ${ai.text.model}`}
          </p>
        </div>
      </section>
    </div>
  );
}
