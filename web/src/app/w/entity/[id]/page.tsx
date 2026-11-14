import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { kindLabel } from "@/lib/i18n";
import { getDb, schema } from "@/lib/db/client";
import { getEntity, listRelations } from "@/lib/services/workspace";
import { predicateLabel } from "@/lib/ontology/predicates";
import { EntityActions } from "@/components/EntityActions";

export const dynamic = "force-dynamic";

export default async function EntityPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const entity = await getEntity(user.workspaceId, id);
  if (!entity) notFound();
  const db = await getDb();
  const locale = await getLocale();
  const ko = locale === "ko";
  const relations = await listRelations(user.workspaceId, [id]);
  const ids = [...new Set(relations.flatMap((r) => [r.fromEntityId, r.toEntityId]))].filter((x) => x !== id);
  const neighbors = ids.length ? await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, user.workspaceId), inArray(schema.entities.id, ids))) : [];
  const nmap = new Map(neighbors.map((n) => [n.id, n]));
  const source = entity.primarySourceId ? (await db.select().from(schema.sources).where(eq(schema.sources.id, entity.primarySourceId)).limit(1))[0] : null;
  const experiences = await db.select().from(schema.experiences).where(and(eq(schema.experiences.workspaceId, user.workspaceId), eq(schema.experiences.entityId, id)));
  const text = (entity.attributes as { text?: string }).text;
  const attrs = Object.entries(entity.attributes).filter(([k, v]) => !["text", "oembed", "isFactNode", "thumbKey", "displayKey", "rawInput", "enrichment", "enrichmentNote", "enrichedBy", "matchScore", "importJobId", "coverSource", "coverCachedAt", "coverCacheError", "coverCacheTriedAt", "credit", "source", "width", "height", "mime", "dominantColor", "derivedFrom", "url"].includes(k) && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0));
  const byLayer = (layer: string) => relations.filter((r) => r.layer === layer && r.status !== "rejected");

  return (
    <div className="mx-auto grid max-w-[1240px] gap-x-12 gap-y-8 px-4 py-8 md:grid-cols-[1.1fr_1fr] md:px-8">
      <div>
        <Link href="/w/world?view=gallery" className="t-small text-ink-3 underline-offset-4 hover:text-ink hover:underline">
          {ko ? "나의 세계로" : "Back to My World"}
        </Link>
        <div className="kind mt-4">
          {kindLabel(locale, entity.kind)}
          {entity.year ? `, ${entity.year}` : ""}
          {entity.privacy === "excluded_from_ai" ? (ko ? ", AI 분석에서 제외됨" : ", excluded from AI") : ""}
        </div>
        <h1 className="t-display mt-1" data-testid="entity-title">
          {entity.title}
        </h1>
        {entity.subtitle && <p className="t-body mt-1 text-ink-2">{entity.subtitle}</p>}
        {entity.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={entity.coverUrl} alt={entity.title} className="mt-5 max-h-[70vh] w-full rounded-[var(--r-2)] bg-surface object-contain" referrerPolicy="no-referrer" />
        )}
        {text && <blockquote className="serif sheet mt-5 p-6 text-[22px] leading-[1.45]">{text}</blockquote>}
        {entity.description && !text && <p className="mt-4 leading-7">{entity.description}</p>}
        {entity.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {entity.tags.map((t) => (
              <Link key={t} href={`/w/world?view=gallery&q=${encodeURIComponent(t)}`} className="rounded-full bg-surface px-2.5 py-0.5 text-[12.5px] hover:bg-surface-2">
                {t}
              </Link>
            ))}
          </div>
        )}
        {attrs.length > 0 && (
          <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {attrs.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="label pt-1">{k.replace(/_/g, " ")}</dt>
                <dd className="break-words">{Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-8 border-t border-line pt-3 text-[12.5px] text-ink-2">
          <div className="label">{ko ? "출처" : "Provenance"}</div>
          {source ? (
            <p className="mt-1">
              {source.kind} via <b>{source.provider}</b>
              {source.url && (
                <>
                  {" · "}
                  <a className="underline" href={source.url} target="_blank" rel="noreferrer noopener">
                    {source.url.slice(0, 80)}
                  </a>
                </>
              )}
              {source.sha256 && <span className="ml-2 font-mono text-ink-3">sha256 {source.sha256.slice(0, 12)}…</span>}
              <span className="ml-2 text-ink-3">{new Date(source.createdAt).toLocaleString()}</span>
            </p>
          ) : (
            <p className="mt-1 text-ink-2">{ko ? "직접 입력했거나 카탈로그 사실에서 만들어졌어요." : "Entered manually or derived from a provider fact."}</p>
          )}
          {Object.keys(entity.externalIds).length > 0 && <p className="mt-1 font-mono text-ink-3">{Object.entries(entity.externalIds).map(([k, v]) => `${k}:${v}`).join("  ")}</p>}
        </div>
      </div>
      <div>
        <EntityActions entity={entity} />
        {(["world", "personal", "interpretation"] as const).map((layer) => {
          const rels = byLayer(layer);
          return (
            <section key={layer} className="mt-6">
              <h2 className="t-h">
                {ko ? (layer === "world" ? "확인된 사실" : layer === "personal" ? "내 연결" : "해석") : layer === "world" ? "Verified facts" : layer === "personal" ? "Your links" : "Interpretations"} <span className="label">{rels.length}</span>
              </h2>
              {rels.length === 0 ? (
                <p className="mt-1 text-xs text-ink-2">{layer === "world" ? "No verified facts yet." : layer === "personal" ? "Place it near other things on the canvas, group or connect it." : "Run “Find relation candidates” in the Constellation."}</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {rels.map((r) => {
                    const otherId = r.fromEntityId === id ? r.toEntityId : r.fromEntityId;
                    const other = nmap.get(otherId);
                    const outgoing = r.fromEntityId === id;
                    return (
                      <li key={r.id} className="flex items-baseline gap-2">
                        <span className="label w-28 flex-none truncate">{predicateLabel(r.predicate, locale)}</span>
                        <Link href={`/w/entity/${otherId}`} className="hover:underline">
                          {other?.title ?? otherId}
                        </Link>
                        <span className="text-[10px] text-ink-3">
                          {r.sourceKind}
                          {r.status === "proposed" ? (ko ? ", 제안" : ", proposed") : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
        <section className="mt-6">
          <h2 className="t-h">{ko ? "살아본 기록" : "Experiences"}</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {experiences.map((x) => (
              <li key={x.id} className="card p-3">
                <div className="label">
                  {new Date(x.happenedAt).toLocaleDateString()}
                  {x.reaction ? ` · ${x.reaction}` : ""}
                </div>
                <p className="mt-1">{x.note}</p>
              </li>
            ))}
          </ul>
        </section>
        <div className="mt-6">
          <Link className="btn btn-ghost" href={`/w/world?view=constellation&focus=${entity.id}`}>
            See in connections
          </Link>
        </div>
      </div>
    </div>
  );
}
