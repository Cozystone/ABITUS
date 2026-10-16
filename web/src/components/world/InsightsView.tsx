import Link from "next/link";
import { InsightsPanel } from "@/components/InsightsPanel";
import { kindLabel, t, type Locale } from "@/lib/i18n";
import type { dashboardStats } from "@/lib/services/workspace";
import { RecentStrip } from "./RecentStrip";

type Stats = Awaited<ReturnType<typeof dashboardStats>>;

/**
 * Insights — "What I am discovering about myself." A living magazine page built from the user's own rows: the
 * sentence, what grew lately, recurring words, interpretations with feedback, lived experiences, open threads. No scores.
 */
export function InsightsView({ stats, ai, titles, locale }: { stats: Stats; ai: { text: { provider: string; model: string }; embeddings: { provider: string; model: string } }; titles: Record<string, string>; locale: Locale }) {
  const ko = locale === "ko";
  const total = stats.kinds.reduce((a, k) => a + k.n, 0);
  const layerCount = (layer: string, status?: string) => stats.layers.filter((l) => l.layer === layer && (!status || l.status === status)).reduce((a, l) => a + l.n, 0);
  const topKinds = [...stats.kinds].sort((a, b) => b.n - a.n).slice(0, 5);
  const kindLine = topKinds.map((k) => (ko ? `${kindLabel("ko", k.kind)} ${k.n}` : `${k.n} ${kindLabel("en", k.kind).toLowerCase()}${k.n > 1 ? "s" : ""}`)).join(" · ");
  const weeks = stats.weekly;
  const activeWeeks = weeks.filter((w) => w.n > 0).length;
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n));
  const accepted = layerCount("interpretation", "accepted");
  const proposed = layerCount("interpretation", "proposed");
  const withCover = stats.recent.filter((e) => e.coverUrl).slice(0, 5);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6" data-testid="insights-view">
      <section className="grid gap-8 md:grid-cols-[1.3fr_1fr] md:items-end">
        <div>
          <p className="eyebrow">{t(locale, "view.insights.purpose")}</p>
          <p className="t-display mt-2">{total === 0 ? (ko ? "아직 읽을 것이 없어요." : "Nothing to read yet.") : t(locale, "insights.summary", { things: total, facts: layerCount("world"), links: layerCount("personal") })}</p>
          <p className="t-body mt-3 max-w-xl text-ink-2">
            {total === 0
              ? ko
                ? "몇 가지가 모이면 해석이 시작돼요. 마음이 움직인 것을 담아보세요. 이 페이지는 스스로 채워집니다."
                : "Interpretations start once there are a few things to read across. Capture what moves you; this page fills itself in."
              : ko
                ? `${t(locale, "insights.mostly")} ${kindLine}. 지금까지 해석 ${accepted}개에 동의했고${activeWeeks ? `, 최근 ${weeks.length}주 중 ${activeWeeks}주에 무언가를 담았어요` : ""}.`
                : `Mostly ${kindLine}. You agreed with ${accepted} interpretation${accepted === 1 ? "" : "s"} so far${activeWeeks ? ` and were active in ${activeWeeks} of the last ${weeks.length} week${weeks.length === 1 ? "" : "s"}` : ""}.`}
          </p>
          {stats.topTags.length > 0 && (
            <p className="t-small mt-3 text-ink-3">
              {t(locale, "insights.words")}:{" "}
              {stats.topTags.slice(0, 12).map((x, i) => (
                <span key={x.tag}>
                  {i > 0 && ", "}
                  <Link href={`/w/world?view=gallery&q=${encodeURIComponent(x.tag)}`} className="hover:text-ink hover:underline">
                    {x.tag}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="grid grid-cols-5 gap-1 overflow-hidden rounded-[var(--r-2)]" aria-hidden>
          {withCover.map((e, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={e.id} src={e.coverUrl!} alt="" className={`h-full w-full object-cover ${i === 0 ? "col-span-2 row-span-2" : ""}`} style={{ minHeight: i === 0 ? 180 : 88 }} loading="lazy" referrerPolicy="no-referrer" />
          ))}
          {withCover.length === 0 && (
            <div className="col-span-5 card p-4">
              <div className="label">{t(locale, "insights.change")}</div>
              <div className="mt-3 flex h-20 items-end gap-1" aria-label={t(locale, "insights.change.aria")}>
                {weeks.length === 0 && <span className="t-small text-ink-3">{t(locale, "insights.noWeeks")}</span>}
                {weeks.map((w) => (
                  <div key={w.week} className="max-w-6 flex-1 rounded-sm bg-ink-2" style={{ height: `${Math.max(6, (w.n / maxWeek) * 100)}%` }} title={`${w.week}: ${w.n}`} />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="mt-8 grid gap-4 md:grid-cols-3">
        <div className="card rule-accent p-4">
          <div className="label">{t(locale, "insights.change")}</div>
          <div className="mt-3 flex h-16 items-end gap-1" aria-label={t(locale, "insights.change.aria")}>
            {weeks.length === 0 && <span className="t-small text-ink-3">{t(locale, "insights.noWeeks")}</span>}
            {weeks.map((w) => (
              <div key={w.week} className="max-w-6 flex-1 rounded-sm bg-ink-2" style={{ height: `${Math.max(6, (w.n / maxWeek) * 100)}%` }} title={`${w.week}: ${w.n}`} />
            ))}
          </div>
          <p className="t-micro mt-2 text-ink-3">{weeks.length ? `${weeks[0].week} → ${weeks[weeks.length - 1].week}` : ""}</p>
        </div>
        <div className="card p-4">
          <div className="label">{t(locale, "insights.growing")}</div>
          <ul className="mt-2 space-y-1">
            {topKinds.slice(0, 4).map((k) => (
              <li key={k.kind} className="flex items-baseline justify-between t-small">
                <Link href={`/w/world?view=gallery&kind=${k.kind}`} className="hover:underline">
                  {kindLabel(locale, k.kind)}
                </Link>
                <span className="text-ink-3">{k.n}</span>
              </li>
            ))}
            {topKinds.length === 0 && <li className="t-small text-ink-3">—</li>}
          </ul>
        </div>
        <div className="card p-4">
          <div className="label">{t(locale, "insights.threads")}</div>
          <p className="t-small mt-2 text-ink-2">
            {proposed > 0 ? (
              <>
                {ko ? `관계 후보 ${proposed}개가 별자리에서 판단을 기다려요. ` : `${proposed} connection candidate${proposed === 1 ? "" : "s"} wait for your judgement in the `}
                <Link href="/w/world?view=constellation" className="underline">
                  {t(locale, "view.constellation")}
                </Link>
                {ko ? "" : "."}
              </>
            ) : ko ? (
              <>
                열린 후보가 없어요. 몇 가지를 더 담고, <Link href="/w/world?view=constellation" className="underline">별자리</Link>에서 “관계 후보 찾기”를 눌러보세요.
              </>
            ) : (
              <>
                No open candidates. Add a few more things, then press “Find relation candidates” in the <Link href="/w/world?view=constellation" className="underline">Constellation</Link>.
              </>
            )}
          </p>
        </div>
      </section>

      {stats.recent.length > 0 && (
        <section className="mt-8">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="t-h">{t(locale, "insights.lately")}</h2>
            <Link href="/w/world?view=gallery" className="t-small text-ink-2 hover:text-ink">
              {t(locale, "view.gallery")} →
            </Link>
          </div>
          <RecentStrip entities={stats.recent} />
        </section>
      )}

      <section className="mt-8">
        <InsightsPanel key={stats.hypotheses.map((h) => h.id + h.status).join("|")} initial={stats.hypotheses} titles={titles} ai={ai} />
      </section>

      <section className="mt-10 grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="t-h">{t(locale, "insights.lived")}</h2>
          <ul className="mt-3 space-y-3">
            {stats.experiences.length === 0 && <li className="t-small text-ink-2">{ko ? "아직 기록이 없어요. 실제로 보고, 듣고, 가보고, 써본 것이 있다면 그 페이지에 한 줄 남겨보세요. 저장보다 살아보는 쪽이 MOTIVE에 더 많이 가르쳐 줘요." : "Nothing logged. When you actually watch, listen, visit or use something, write a line on its page. Living with things teaches MOTIVE more than saving them."}</li>}
            {stats.experiences.map((x) => (
              <li key={x.id} className="border-l-2 border-accent pl-3">
                <div className="label">
                  {new Date(x.happenedAt).toLocaleDateString(ko ? "ko-KR" : "en-GB")}
                  {x.reaction ? ` · ${x.reaction}` : ""}
                  {x.entityId && (
                    <>
                      {" · "}
                      <Link href={`/w/entity/${x.entityId}`} className="hover:underline">
                        {titles[x.entityId] ?? ""}
                      </Link>
                    </>
                  )}
                </div>
                <p className="t-body mt-1">{x.note}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="t-h">{t(locale, "insights.interpretations")}</h2>
          <p className="t-micro mt-3 text-ink-3">
            {t(locale, "insights.runsOn")}: {ai.text.provider === "none" ? (ko ? "규칙만 (언어 모델 없음)" : "rules only (no language model configured)") : `${ai.text.provider} · ${ai.text.model}`}
            {ai.embeddings.provider !== "none" ? ` + ${ai.embeddings.model}` : ""}. {ko ? "모든 해석은 근거가 된 항목을 인용하며, 당신에 대한 판정이 아니에요." : "Every claim cites the items it rests on; nothing here is a verdict about you."}
          </p>
        </div>
      </section>
    </div>
  );
}
