import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { dashboardStats, listEntities } from "@/lib/services/workspace";
import { aiStatus } from "@/lib/ai/providers";
import { InsightsPanel } from "@/components/InsightsPanel";
import { EntityCard } from "@/components/EntityCard";
import { KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";
import type { EntityKind } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const [stats, ai, all] = await Promise.all([dashboardStats(user.workspaceId), aiStatus(), listEntities(user.workspaceId, { limit: 400, includeFactNodes: true })]);
  const titles = Object.fromEntries(all.map((e) => [e.id, e.title]));
  const total = stats.kinds.reduce((a, k) => a + k.n, 0);
  const maxWeek = Math.max(1, ...stats.weekly.map((w) => w.n));
  const layerCount = (layer: string, status?: string) => stats.layers.filter((l) => l.layer === layer && (!status || l.status === status)).reduce((a, l) => a + l.n, 0);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="serif text-3xl">Dashboard</h1>
      <p className="mt-1 text-sm text-ink-2">A living picture of what you keep, how it connects, and what you have actually tried. Nothing here is a verdict.</p>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="card p-4">
          <div className="label">Archive</div>
          <div className="serif mt-1 text-4xl" data-testid="dash-total">
            {total}
          </div>
          <ul className="mt-2 space-y-1 text-xs">
            {stats.kinds
              .sort((a, b) => b.n - a.n)
              .map((k) => (
                <li key={k.kind} className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ background: KIND_COLORS[k.kind] }} />
                  <Link href={`/w/archive?kind=${k.kind}`} className="hover:underline">
                    {KIND_LABEL[k.kind as EntityKind] ?? k.kind}
                  </Link>
                  <span className="ml-auto font-mono">{k.n}</span>
                  <span className="h-1 rounded bg-ink-3/40" style={{ width: `${(k.n / Math.max(1, total)) * 80}px` }} />
                </li>
              ))}
          </ul>
        </div>
        <div className="card p-4">
          <div className="label">Connections</div>
          <ul className="mt-2 space-y-1 text-sm">
            <li className="flex justify-between">
              <span>World facts</span>
              <span className="font-mono">{layerCount("world")}</span>
            </li>
            <li className="flex justify-between">
              <span>Personal links</span>
              <span className="font-mono">{layerCount("personal")}</span>
            </li>
            <li className="flex justify-between">
              <span>Interpretations accepted</span>
              <span className="font-mono">{layerCount("interpretation", "accepted")}</span>
            </li>
            <li className="flex justify-between text-ink-2">
              <span>Interpretations proposed</span>
              <span className="font-mono">{layerCount("interpretation", "proposed")}</span>
            </li>
          </ul>
          <Link className="btn btn-ghost mt-3" href="/w/graph">
            Open connections
          </Link>
        </div>
        <div className="card p-4">
          <div className="label">Capture rhythm (per week)</div>
          <div className="mt-3 flex h-24 items-end gap-1">
            {stats.weekly.length === 0 && <span className="text-xs text-ink-3">No activity yet.</span>}
            {stats.weekly.map((w) => (
              <div key={w.week} className="flex-1 bg-ink-2" style={{ height: `${(w.n / maxWeek) * 100}%` }} title={`${w.week}: ${w.n}`} />
            ))}
          </div>
          <div className="label mt-3">Recurring tags</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {stats.topTags.map((t) => (
              <Link key={t.tag} href={`/w/archive?q=${encodeURIComponent(t.tag)}`} className="rounded bg-paper px-1.5 py-0.5 text-xs hover:underline">
                {t.tag} <span className="text-ink-3">{t.n}</span>
              </Link>
            ))}
            {stats.topTags.length === 0 && <span className="text-xs text-ink-3">Tags appear as you save from providers.</span>}
          </div>
        </div>
      </div>

      <div className="mt-8">
        <InsightsPanel key={stats.hypotheses.map((h) => h.id + h.status).join("|")} initial={stats.hypotheses} titles={titles} ai={ai} />
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-[2fr_1fr]">
        <section>
          <h2 className="serif text-2xl">Recent</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {stats.recent.map((e) => (
              <EntityCard key={e.id} e={e} compact />
            ))}
          </div>
        </section>
        <section>
          <h2 className="serif text-2xl">Experiences</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {stats.experiences.length === 0 && <li className="text-ink-2">Log what you actually tried from an item&apos;s page. Reflection improves the model more than saving does.</li>}
            {stats.experiences.map((x) => (
              <li key={x.id} className="card p-3">
                <div className="label">
                  {new Date(x.happenedAt).toLocaleDateString()} {x.reaction ? `· ${x.reaction}` : ""} {x.entityId ? `· ${titles[x.entityId] ?? ""}` : ""}
                </div>
                <p className="mt-1">{x.note}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
