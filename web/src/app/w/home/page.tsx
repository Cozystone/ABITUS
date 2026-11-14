import Link from "next/link";
import { desc, eq, and, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { listEntities, listRelations } from "@/lib/services/workspace";
import { buildDaily } from "@/lib/services/daily";
import { predicateLabel } from "@/lib/ontology/predicates";
import { getLocale } from "@/lib/i18n-server";
import { t, formatDate, type Key } from "@/lib/i18n";
import { RecentStrip } from "@/components/world/RecentStrip";
import { HomeHero } from "@/components/home/HomeHero";
import { DailyMotive } from "@/components/home/DailyMotive";
import { OpenPanelCard } from "@/components/home/OpenPanelCard";

export const dynamic = "force-dynamic";

/**
 * Home — not a dashboard. Today's ABITUS (finite), what is new in your archive, something worth rediscovering,
 * a new connection, where you left off. No infinite feed: it ends.
 */
export default async function HomePage() {
  const user = await requireUser();
  const locale = await getLocale();
  const db = await getDb();
  const recent = await listEntities(user.workspaceId, { limit: 12 });
  const all = await listEntities(user.workspaceId, { limit: 400 });
  const rediscover = pickRediscover(all);
  const relations = (await listRelations(user.workspaceId)).filter((r) => r.layer !== "world").sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 4);
  const relIds = [...new Set(relations.flatMap((r) => [r.fromEntityId, r.toEntityId]))];
  const relEntities = relIds.length ? await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, user.workspaceId), inArray(schema.entities.id, relIds))) : [];
  const titles = new Map(relEntities.map((e) => [e.id, e.title]));
  const [canvas] = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, user.workspaceId)).orderBy(desc(schema.canvasDocuments.updatedAt)).limit(1);
  const [reco] = await db.select().from(schema.recommendations).where(and(eq(schema.recommendations.workspaceId, user.workspaceId), eq(schema.recommendations.status, "new"))).orderBy(desc(schema.recommendations.createdAt)).limit(1);
  const [hyp] = await db.select().from(schema.hypotheses).where(and(eq(schema.hypotheses.workspaceId, user.workspaceId), eq(schema.hypotheses.status, "proposed"))).orderBy(desc(schema.hypotheses.createdAt)).limit(1);
  const empty = all.length === 0;
  const daily = empty ? null : await buildDaily(user.workspaceId, locale);
  const tt = (k: Key, vars?: Record<string, string | number>) => t(locale, k, vars);

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 md:px-8" data-testid="home">
      <HomeHero name={user.displayName} count={all.length} empty={empty} />

      {daily && <DailyMotive date={daily.date} items={daily.items} />}

      {recent.length > 0 && (
        <section className="mt-12 border-t border-line pt-4">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="t-title">{tt("home.recent")}</h2>
            <Link href="/w/world?view=gallery" className="t-small text-ink-2 underline-offset-4 hover:text-ink hover:underline">
              {tt("nav.world")}
            </Link>
          </div>
          <RecentStrip entities={recent} />
        </section>
      )}

      {!empty && (
        <section className="mt-12 grid gap-x-10 gap-y-8 border-t border-line pt-4 md:grid-cols-3">
          <div>
            <h2 className="t-h">{tt("home.rediscover")}</h2>
            {rediscover ? (
              <div className="mt-3">
                <OpenPanelCard e={rediscover} />
              </div>
            ) : (
              <p className="t-small mt-2 text-ink-2">{tt("home.rediscover.empty")}</p>
            )}
          </div>
          <div>
            <h2 className="t-h">{tt("home.connections")}</h2>
            {relations.length === 0 ? (
              <p className="t-small mt-2 text-ink-2">{tt("home.rediscover.empty")}</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {relations.map((r) => (
                  <li key={r.id} className="t-body">
                    <Link href={`/w/entity/${r.fromEntityId}`} className="font-medium hover:underline">
                      {titles.get(r.fromEntityId)}
                    </Link>{" "}
                    <span className="text-ink-3">{predicateLabel(r.predicate, locale)}</span>{" "}
                    <Link href={`/w/entity/${r.toEntityId}`} className="font-medium hover:underline">
                      {titles.get(r.toEntityId)}
                    </Link>
                    {r.status === "proposed" && <span className="ml-1 text-[11px] text-accent">{tt("home.proposed")}</span>}
                  </li>
                ))}
              </ul>
            )}
            {hyp && (
              <p className="t-small mt-3 border-t border-line pt-3 text-ink-2">
                {tt("home.interpretation")} <i>{hyp.title}</i>.{" "}
                <Link href="/w/world?view=insights" className="underline">
                  {tt("home.interpretation.read")}
                </Link>
              </p>
            )}
          </div>
          <div>
            <h2 className="t-h">{tt("home.continue")}</h2>
            <ul className="t-body mt-3 space-y-2.5">
              <li>
                <Link href={`/w/world?view=board${canvas ? `&canvas=${canvas.id}` : ""}`} className="hover:underline">
                  {tt("home.board")}
                  {canvas ? ` · ${canvas.name}` : ""}
                </Link>
                {canvas && <span className="ml-1 text-ink-3">{formatDate(locale, canvas.updatedAt)}</span>}
              </li>
              <li>
                <Link href="/w/discover" className="hover:underline">
                  {tt("home.discoverTry")}
                </Link>
              </li>
              {reco && (
                <li className="border-t border-line pt-2">
                  <span className="text-ink-3">{tt("home.waiting")}</span> {(reco.candidate as { title?: string }).title}
                </li>
              )}
            </ul>
          </div>
        </section>
      )}

      {empty && (
        <section className="mt-10">
          <h2 className="t-title mb-4">{tt("home.day")}</h2>
          <ol className="grid gap-3 md:grid-cols-4">
            {([1, 2, 3, 4] as const).map((i) => (
              <li key={i} className="border-t border-ink pt-3">
                <div className="display text-[28px] font-bold leading-none text-ink-3">{i}</div>
                <div className="t-h mt-1">{tt(`home.step${i}.t` as Key)}</div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** One older item per day, deterministic for the day so Home does not shuffle on every visit. */
function pickRediscover<T extends { createdAt: Date }>(all: T[]): T | null {
  const seed = new Date().getDate();
  const older = all.filter((e) => Date.now() - +new Date(e.createdAt) > 3 * 864e5);
  return older.length ? older[seed % older.length] : all.length > 3 ? all[seed % all.length] : null;
}
