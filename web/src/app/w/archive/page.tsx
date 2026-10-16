import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listEntities } from "@/lib/services/workspace";
import { EntityCard } from "@/components/EntityCard";
import { ENTITY_KINDS } from "@/lib/db/schema";
import { KIND_LABEL } from "@/lib/capture/classify";

export const dynamic = "force-dynamic";

/** The archive is the user's world: a wall of things first, controls second. */
export default async function ArchivePage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string }> }) {
  const user = await requireUser();
  const { q, kind } = await searchParams;
  const entities = await listEntities(user.workspaceId, { q, kind, limit: 300 });
  const kindsPresent = new Set(entities.map((e) => e.kind));
  const latest = entities[0];
  return (
    <div className="px-4 py-5 md:px-6">
      <div className="mb-5 flex flex-wrap items-baseline gap-x-5 gap-y-2">
        <h1 className="serif text-3xl md:text-4xl">{q ? `“${q}”` : kind ? KIND_LABEL[kind as keyof typeof KIND_LABEL] ?? kind : "What you keep"}</h1>
        <span className="label" data-testid="archive-count">
          {entities.length} item{entities.length !== 1 ? "s" : ""}
          {latest && !q && !kind ? ` · latest ${new Date(latest.createdAt).toLocaleDateString()}` : ""}
        </span>
        <form className="ml-auto flex gap-2" action="/w/archive">
          <input className="input w-48 md:w-64" name="q" placeholder="Search" defaultValue={q ?? ""} data-testid="archive-search" />
          {kind && <input type="hidden" name="kind" value={kind} />}
          <button className="btn btn-ghost" type="submit">
            Search
          </button>
        </form>
      </div>
      <div className="mb-5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <Link href={`/w/archive${q ? `?q=${encodeURIComponent(q)}` : ""}`} className={!kind ? "text-ink underline underline-offset-4" : "text-ink-3 hover:text-ink"}>
          All
        </Link>
        {ENTITY_KINDS.filter((k) => kindsPresent.has(k) || kind === k).map((k) => (
          <Link key={k} href={`/w/archive?kind=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={kind === k ? "text-ink underline underline-offset-4" : "text-ink-3 hover:text-ink"}>
            {KIND_LABEL[k]}
          </Link>
        ))}
      </div>
      {entities.length === 0 ? (
        <div className="mx-auto my-16 max-w-lg text-center">
          <p className="serif text-3xl">Nothing here yet.</p>
          <p className="mt-3 text-sm text-ink-2">
            {q || kind ? "Nothing matches. Try another word or kind." : "Paste a link, name a film or a song, write down a line, or photograph something you keep looking at. It all lands here."}
          </p>
          {!q && !kind && (
            <Link href="/m/capture" className="btn btn-primary mt-5 md:hidden">
              Capture something
            </Link>
          )}
        </div>
      ) : (
        <div className="columns-2 gap-3 sm:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6">
          {entities.map((e) => (
            <EntityCard key={e.id} e={e} flow />
          ))}
        </div>
      )}
    </div>
  );
}
