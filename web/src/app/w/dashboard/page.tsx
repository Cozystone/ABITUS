import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { dashboardStats, listEntities } from "@/lib/services/workspace";
import { aiStatus } from "@/lib/ai/providers";
import { InsightsPanel } from "@/components/InsightsPanel";
import { EntityCard } from "@/components/EntityCard";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { EntityKind } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/**
 * Reflect — not a metrics dashboard. The things you have been keeping come first, then what MOTIVE thinks connects
 * them, then what you actually tried. Counts are a quiet line of text, not KPI tiles.
 */
export default async function ReflectPage() {
  const user = await requireUser();
  const [stats, ai, all] = await Promise.all([dashboardStats(user.workspaceId), aiStatus(), listEntities(user.workspaceId, { limit: 400, includeFactNodes: true })]);
  const titles = Object.fromEntries(all.map((e) => [e.id, e.title]));
  const total = stats.kinds.reduce((a, k) => a + k.n, 0);
  const layerCount = (layer: string, status?: string) => stats.layers.filter((l) => l.layer === layer && (!status || l.status === status)).reduce((a, l) => a + l.n, 0);
  const kindLine = stats.kinds
    .sort((a, b) => b.n - a.n)
    .slice(0, 5)
    .map((k) => `${k.n} ${(KIND_LABEL[k.kind as EntityKind] ?? k.kind).toLowerCase()}${k.n > 1 && !/s$/.test(k.kind) ? "s" : ""}`)
    .join(" · ");
  const weeks = stats.weekly;
  const activeWeeks = weeks.filter((w) => w.n > 0).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
      <header className="mb-8">
        <h1 className="serif text-4xl md:text-5xl">Reflect</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-2">
          {total === 0
            ? "Your world is empty for now. Everything you keep will gather here, and MOTIVE will start noticing what runs through it."
            : `You keep ${total} thing${total === 1 ? "" : "s"}${kindLine ? ` — ${kindLine}` : ""}. ${layerCount("world")} verified facts link them; you have drawn ${layerCount("personal")} connections yourself and agreed with ${layerCount("interpretation", "accepted")} interpretation${layerCount("interpretation", "accepted") === 1 ? "" : "s"}.${activeWeeks ? ` Active in ${activeWeeks} of the last ${weeks.length} week${weeks.length === 1 ? "" : "s"}.` : ""}`}
        </p>
        {stats.topTags.length > 0 && (
          <p className="mt-2 text-xs text-ink-3">
            Words that keep returning:{" "}
            {stats.topTags.slice(0, 10).map((t, i) => (
              <span key={t.tag}>
                {i > 0 && ", "}
                <Link href={`/w/archive?q=${encodeURIComponent(t.tag)}`} className="hover:text-ink hover:underline">
                  {t.tag}
                </Link>
              </span>
            ))}
          </p>
        )}
      </header>

      {stats.recent.length > 0 && (
        <section className="mb-10">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="serif text-2xl">Lately</h2>
            <Link href="/w/archive" className="label hover:text-ink">
              All of it →
            </Link>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin">
            {stats.recent.map((e) => (
              <div key={e.id} className="w-44 flex-none md:w-52">
                <EntityCard e={e} compact />
              </div>
            ))}
          </div>
        </section>
      )}

      <InsightsPanel key={stats.hypotheses.map((h) => h.id + h.status).join("|")} initial={stats.hypotheses} titles={titles} ai={ai} />

      <section className="mt-10 grid gap-8 md:grid-cols-[1fr_1fr]">
        <div>
          <h2 className="serif text-2xl">Lived</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {stats.experiences.length === 0 && <li className="text-ink-2">Nothing logged yet. When you actually watch, listen, visit or use something, write a line on its page. Living with things teaches MOTIVE more than saving them.</li>}
            {stats.experiences.map((x) => (
              <li key={x.id} className="border-l-2 border-line pl-3">
                <div className="label">
                  {new Date(x.happenedAt).toLocaleDateString()}
                  {x.reaction ? ` · ${x.reaction}` : ""}
                  {x.entityId ? (
                    <>
                      {" · "}
                      <Link href={`/w/entity/${x.entityId}`} className="hover:underline">
                        {titles[x.entityId] ?? ""}
                      </Link>
                    </>
                  ) : null}
                </div>
                <p className="mt-1 leading-6">{x.note}</p>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="serif text-2xl">Threads</h2>
          <p className="mt-3 text-sm leading-6 text-ink-2">
            {layerCount("interpretation", "proposed") > 0 ? (
              <>
                {layerCount("interpretation", "proposed")} connection candidate{layerCount("interpretation", "proposed") === 1 ? "" : "s"} wait for your judgement in{" "}
                <Link href="/w/graph" className="underline">
                  Connections
                </Link>
                . Accept the ones that ring true; reject the rest. Nothing is decided for you.
              </>
            ) : (
              <>
                No open candidates. Keep a few more things, then press “Find relation candidates” in{" "}
                <Link href="/w/graph" className="underline">
                  Connections
                </Link>
                .
              </>
            )}
          </p>
          <p className="mt-3 text-xs text-ink-3">
            Interpretation runs on {ai.text.provider === "none" ? "rules only (no language model configured)" : `${ai.text.provider} · ${ai.text.model}`}
            {ai.embeddings.provider !== "none" ? ` with ${ai.embeddings.model} embeddings` : ""}. Every claim must cite the items it rests on.
          </p>
        </div>
      </section>
    </div>
  );
}
