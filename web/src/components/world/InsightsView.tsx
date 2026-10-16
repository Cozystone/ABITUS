import Link from "next/link";
import { InsightsPanel } from "@/components/InsightsPanel";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { EntityKind } from "@/lib/db/schema";
import type { dashboardStats } from "@/lib/services/workspace";
import { RecentStrip } from "./RecentStrip";

type Stats = Awaited<ReturnType<typeof dashboardStats>>;

/**
 * Insights — "What I am discovering about myself." A living page built from the user's own rows: lately, recurring
 * words, interpretations with feedback, lived experiences, open threads, change over time. No scores, no types.
 */
export function InsightsView({ stats, ai, titles }: { stats: Stats; ai: { text: { provider: string; model: string }; embeddings: { provider: string; model: string } }; titles: Record<string, string> }) {
  const total = stats.kinds.reduce((a, k) => a + k.n, 0);
  const layerCount = (layer: string, status?: string) => stats.layers.filter((l) => l.layer === layer && (!status || l.status === status)).reduce((a, l) => a + l.n, 0);
  const kindLine = stats.kinds
    .sort((a, b) => b.n - a.n)
    .slice(0, 5)
    .map((k) => `${k.n} ${(KIND_LABEL[k.kind as EntityKind] ?? k.kind).toLowerCase()}${k.n > 1 && !/s$/.test(k.kind) ? "s" : ""}`)
    .join(" · ");
  const weeks = stats.weekly;
  const activeWeeks = weeks.filter((w) => w.n > 0).length;
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6" data-testid="insights-view">
      <section className="grid gap-6 md:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="t-display">{total === 0 ? "Nothing to read yet." : `${total} things, ${layerCount("world")} facts, ${layerCount("personal")} of your own links.`}</p>
          <p className="t-body mt-3 max-w-xl text-ink-2">
            {total === 0
              ? "Interpretations start once there are a few things to read across. Capture what moves you; this page fills itself in."
              : `Mostly ${kindLine}. You agreed with ${layerCount("interpretation", "accepted")} interpretation${layerCount("interpretation", "accepted") === 1 ? "" : "s"} so far${activeWeeks ? ` and were active in ${activeWeeks} of the last ${weeks.length} week${weeks.length === 1 ? "" : "s"}` : ""}.`}
          </p>
          {stats.topTags.length > 0 && (
            <p className="t-small mt-3 text-ink-3">
              Recurring words:{" "}
              {stats.topTags.slice(0, 12).map((t, i) => (
                <span key={t.tag}>
                  {i > 0 && ", "}
                  <Link href={`/w/world?view=gallery&q=${encodeURIComponent(t.tag)}`} className="hover:text-ink hover:underline">
                    {t.tag}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="card p-4">
          <div className="label">Change over time</div>
          <div className="mt-3 flex h-20 items-end gap-1" aria-label="Captures per week">
            {weeks.length === 0 && <span className="t-small text-ink-3">No weeks yet.</span>}
            {weeks.map((w) => (
              <div key={w.week} className="max-w-6 flex-1 rounded-sm bg-ink-2" style={{ height: `${Math.max(6, (w.n / maxWeek) * 100)}%` }} title={`${w.week}: ${w.n}`} />
            ))}
          </div>
          <p className="t-micro mt-2 text-ink-3">{weeks.length ? `${weeks[0].week} → ${weeks[weeks.length - 1].week}` : ""}</p>
        </div>
      </section>

      {stats.recent.length > 0 && (
        <section className="mt-8">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="t-h">Lately</h2>
            <Link href="/w/world?view=gallery" className="t-small text-ink-2 hover:text-ink">
              Gallery →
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
          <h2 className="t-h">Lived</h2>
          <ul className="mt-3 space-y-3">
            {stats.experiences.length === 0 && <li className="t-small text-ink-2">Nothing logged. When you actually watch, listen, visit or use something, write a line on its page. Living with things teaches MOTIVE more than saving them.</li>}
            {stats.experiences.map((x) => (
              <li key={x.id} className="border-l-2 border-line pl-3">
                <div className="label">
                  {new Date(x.happenedAt).toLocaleDateString()}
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
          <h2 className="t-h">Threads to pick up</h2>
          <p className="t-body mt-3 text-ink-2">
            {layerCount("interpretation", "proposed") > 0 ? (
              <>
                {layerCount("interpretation", "proposed")} connection candidate{layerCount("interpretation", "proposed") === 1 ? "" : "s"} wait for your judgement in the{" "}
                <Link href="/w/world?view=constellation" className="underline">
                  Constellation
                </Link>
                . Accept what rings true; reject the rest.
              </>
            ) : (
              <>
                No open candidates. Add a few more things, then press “Find relation candidates” in the{" "}
                <Link href="/w/world?view=constellation" className="underline">
                  Constellation
                </Link>
                .
              </>
            )}
          </p>
          <p className="t-micro mt-3 text-ink-3">
            Interpretation runs on {ai.text.provider === "none" ? "rules only (no language model configured)" : `${ai.text.provider} · ${ai.text.model}`}
            {ai.embeddings.provider !== "none" ? ` with ${ai.embeddings.model} embeddings` : ""}. Every claim cites the items it rests on; nothing here is a verdict about you.
          </p>
        </div>
      </section>
    </div>
  );
}
