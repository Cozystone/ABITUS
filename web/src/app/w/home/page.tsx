import Link from "next/link";
import { desc, eq, and, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";
import { listEntities, listRelations } from "@/lib/services/workspace";
import { predicateLabel } from "@/lib/ontology/predicates";
import { RecentStrip } from "@/components/world/RecentStrip";
import { HomeHero } from "@/components/home/HomeHero";
import { MediaCard } from "@/components/gallery/MediaCard";
import { OpenPanelCard } from "@/components/home/OpenPanelCard";

export const dynamic = "force-dynamic";

/**
 * Home — not a dashboard. What is new in your archive, something worth rediscovering, a new connection, where you
 * left off, one small experiment. No infinite feed: it ends.
 */
export default async function HomePage() {
  const user = await requireUser();
  const db = await getDb();
  const recent = await listEntities(user.workspaceId, { limit: 10 });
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6" data-testid="home">
      <HomeHero name={user.displayName} count={all.length} empty={empty} />

      {recent.length > 0 && (
        <section className="mt-8">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="t-h">Recently kept</h2>
            <Link href="/w/world?view=gallery" className="t-small text-ink-2 hover:text-ink">
              My World →
            </Link>
          </div>
          <RecentStrip entities={recent} />
        </section>
      )}

      {!empty && (
        <section className="mt-8 grid gap-4 md:grid-cols-3">
          <div className="card p-4">
            <div className="label">Worth another look</div>
            {rediscover ? (
              <div className="mt-3">
                <OpenPanelCard e={rediscover} />
              </div>
            ) : (
              <p className="t-small mt-2 text-ink-2">Once your world has a little history, something older resurfaces here each day.</p>
            )}
          </div>
          <div className="card p-4">
            <div className="label">New connections</div>
            {relations.length === 0 ? (
              <p className="t-small mt-2 text-ink-2">
                Arrange things on the{" "}
                <Link href="/w/world?view=board" className="underline">
                  board
                </Link>{" "}
                or press “Find relation candidates” in the{" "}
                <Link href="/w/world?view=constellation" className="underline">
                  constellation
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {relations.map((r) => (
                  <li key={r.id} className="t-small">
                    <Link href={`/w/entity/${r.fromEntityId}`} className="font-medium hover:underline">
                      {titles.get(r.fromEntityId)}
                    </Link>{" "}
                    <span className="text-ink-3">{predicateLabel(r.predicate)}</span>{" "}
                    <Link href={`/w/entity/${r.toEntityId}`} className="font-medium hover:underline">
                      {titles.get(r.toEntityId)}
                    </Link>
                    {r.status === "proposed" && <span className="ml-1 text-[11px] text-accent">proposed</span>}
                  </li>
                ))}
              </ul>
            )}
            {hyp && (
              <p className="t-small mt-3 border-t border-line pt-3 text-ink-2">
                An interpretation waits for you: <i>{hyp.title}</i>.{" "}
                <Link href="/w/world?view=insights" className="underline">
                  Read it
                </Link>
              </p>
            )}
          </div>
          <div className="card p-4">
            <div className="label">Continue</div>
            <ul className="mt-2 space-y-2 t-small">
              <li>
                <Link href={`/w/world?view=board${canvas ? `&canvas=${canvas.id}` : ""}`} className="hover:underline">
                  Back to the board{canvas ? ` · ${canvas.name}` : ""}
                </Link>
                {canvas && <span className="ml-1 text-ink-3">{new Date(canvas.updatedAt).toLocaleDateString()}</span>}
              </li>
              <li>
                <Link href="/w/discover" className="hover:underline">
                  Try a short experiment in Discover
                </Link>
              </li>
              {reco && (
                <li className="border-t border-line pt-2">
                  <span className="text-ink-3">Waiting in Discover:</span> {(reco.candidate as { title?: string }).title}
                </li>
              )}
            </ul>
          </div>
        </section>
      )}

      {empty && (
        <section className="mt-8">
          <p className="label mb-2">What a day in MOTIVE looks like</p>
          <ol className="grid gap-3 md:grid-cols-4">
            {[
              ["Capture", "A link from your phone's share sheet, a photo of a chair, a line from a book."],
              ["Context", "MOTIVE finds the maker, the year, the genre, the place — from real catalogues."],
              ["Connect", "Arrange things on the board; see facts, your links and interpretations as lines."],
              ["Live", "Try one adjacent thing this week. Write a line about how it went."],
            ].map(([t, d], i) => (
              <li key={t} className="card p-4">
                <div className="label">0{i + 1}</div>
                <div className="t-h mt-1">{t}</div>
                <p className="t-small mt-1 text-ink-2">{d}</p>
              </li>
            ))}
          </ol>
        </section>
      )}
      <MediaCardStyleProbe />
    </div>
  );
}

/** One older item per day, deterministic for the day so Home does not shuffle on every visit. */
function pickRediscover<T extends { createdAt: Date }>(all: T[]): T | null {
  const seed = new Date().getDate();
  const older = all.filter((e) => Date.now() - +new Date(e.createdAt) > 3 * 864e5);
  return older.length ? older[seed % older.length] : all.length > 3 ? all[seed % all.length] : null;
}

/** Keeps MediaCard referenced for the server bundle without rendering. */
function MediaCardStyleProbe() {
  void MediaCard;
  return null;
}
