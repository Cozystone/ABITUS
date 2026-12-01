import Link from "next/link";
import { desc, eq, and, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { listEntities, listRelations } from "@/lib/services/workspace";
import { buildDaily } from "@/lib/services/daily";
import { buildShelves } from "@/lib/services/home";
import { loadWorld } from "@/lib/engine";
import { SAMPLE_ENTITIES } from "@/lib/samples";
import { predicateLabel } from "@/lib/ontology/predicates";
import { getLocale } from "@/lib/i18n-server";
import { t, formatDate, kindLabel, type Key } from "@/lib/i18n";
import { RecentStrip } from "@/components/world/RecentStrip";
import { ProfileWall } from "@/components/profile/ProfileWall";
import { HomeWall } from "@/components/home/HomeWall";
import type { EntityCandidate } from "@/lib/providers/types";
import { recentRecommendations } from "@/lib/services/discover";
import { DailyMotive } from "@/components/home/DailyMotive";

export const dynamic = "force-dynamic";

/**
 * Home: today's set, then shelves of the person's own things gathered around what runs through their world, what
 * they kept last, new connections and where they left off. Everything is theirs, and it ends.
 */
export default async function HomePage() {
  const user = await requireUser();
  const locale = await getLocale();
  const db = await getDb();
  const recent = await listEntities(user.workspaceId, { limit: 12 });
  const all = await listEntities(user.workspaceId, { limit: 400 });
  const relations = (await listRelations(user.workspaceId)).filter((r) => r.layer !== "world").sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 4);
  const relIds = [...new Set(relations.flatMap((r) => [r.fromEntityId, r.toEntityId]))];
  const relEntities = relIds.length ? await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, user.workspaceId), inArray(schema.entities.id, relIds))) : [];
  const titles = new Map(relEntities.map((e) => [e.id, e.title]));
  const [canvas] = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, user.workspaceId)).orderBy(desc(schema.canvasDocuments.updatedAt)).limit(1);
  const [reco] = await db.select().from(schema.recommendations).where(and(eq(schema.recommendations.workspaceId, user.workspaceId), eq(schema.recommendations.status, "new"))).orderBy(desc(schema.recommendations.createdAt)).limit(1);
  const [hyp] = await db.select().from(schema.hypotheses).where(and(eq(schema.hypotheses.workspaceId, user.workspaceId), eq(schema.hypotheses.status, "proposed"))).orderBy(desc(schema.hypotheses.createdAt)).limit(1);
  const empty = all.length === 0;
  const picks = empty ? [] : await recentRecommendations(user.workspaceId, 48);
  const now = new Date();
  const world = empty ? null : await loadWorld(user.workspaceId);
  const daily = world ? await buildDaily(user.workspaceId, now, world) : null;
  const shelves = world ? buildShelves(world, locale, now, { exclude: new Set(daily?.items.map((i) => i.entity.id)) }) : [];
  const tt = (k: Key, vars?: Record<string, string | number>) => t(locale, k, vars);

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-5 md:px-7" data-testid="home">
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="display text-2xl font-semibold tracking-tight">{locale === "ko" ? "홈" : "Home"}</h1>
        <Link className="t-small text-ink-2 hover:underline" href="/w/discover">{tt("nav.discover")} ↗</Link>
      </header>
      {!empty && <HomeWall kept={all.map(e => e.title)} initial={picks.map(p => ({ id: p.id, candidate: p.candidate as unknown as EntityCandidate }))} />}

      {daily && <DailyMotive date={daily.date} items={daily.items} />}

      {shelves.map((shelf) => (
        <section key={shelf.key} className="mt-12 border-t border-line pt-4" data-testid="home-shelf">
          <h2 className="t-title mb-4">{shelf.title}</h2>
          <RecentStrip entities={shelf.items} testid="shelf-strip" level />
        </section>
      ))}

      {empty && (
        <section className="mt-10 border-t border-ink pt-4" data-testid="home-samples">
          <p className="t-small mb-4 text-ink-3">{tt("card.sample")}</p>
          <ProfileWall items={SAMPLE_ENTITIES} />
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-12 border-t border-line pt-4">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="t-title">{tt("home.recent")}</h2>
            <Link href="/w/world?view=gallery" className="t-small text-ink-2 underline-offset-4 hover:text-ink hover:underline">
              {tt("nav.world")}
            </Link>
          </div>
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {recent.map((item) => (
              <li key={item.id} className="min-w-0 border-b border-line">
                <Link href={`/w/entity/${item.id}`} className="flex min-h-14 items-center gap-3 py-2 hover:underline">
                  {item.coverUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.coverUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-12 shrink-0 rounded object-cover" />
                  )}
                  <span className="line-clamp-2 flex-1 text-sm font-medium">{item.title}</span>
                  <span className="t-small shrink-0 text-ink-3">{kindLabel(locale, item.kind)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!empty && (
        <section className="mt-12 grid gap-x-10 gap-y-8 border-t border-line pt-4 md:grid-cols-2">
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
                <Link href="/w/world?view=insights" className="italic hover:underline">
                  {hyp.title}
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
                  <Link href="/w/discover" className="hover:underline">{(reco.candidate as { title?: string }).title}</Link>
                </li>
              )}
            </ul>
          </div>
        </section>
      )}

    </div>
  );
}
