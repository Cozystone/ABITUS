import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listEntities } from "@/lib/services/workspace";
import { EntityCard } from "@/components/EntityCard";
import { ENTITY_KINDS } from "@/lib/db/schema";
import { KIND_LABEL } from "@/lib/capture/classify";

export const dynamic = "force-dynamic";

export default async function ArchivePage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string }> }) {
  const user = await requireUser();
  const { q, kind } = await searchParams;
  const entities = await listEntities(user.workspaceId, { q, kind, limit: 300 });
  return (
    <div className="px-4 py-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="serif text-2xl">Archive</h1>
        <form className="flex gap-2" action="/w/archive">
          <input className="input w-64" name="q" placeholder="Search titles, notes, tags" defaultValue={q ?? ""} data-testid="archive-search" />
          {kind && <input type="hidden" name="kind" value={kind} />}
          <button className="btn" type="submit">
            Search
          </button>
        </form>
        <div className="flex flex-wrap gap-1 text-xs">
          <Link href={`/w/archive${q ? `?q=${encodeURIComponent(q)}` : ""}`} className={`rounded px-2 py-1 ${!kind ? "bg-ink text-paper" : "hover:bg-paper-3"}`}>
            All
          </Link>
          {ENTITY_KINDS.map((k) => (
            <Link key={k} href={`/w/archive?kind=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`rounded px-2 py-1 ${kind === k ? "bg-ink text-paper" : "hover:bg-paper-3"}`}>
              {KIND_LABEL[k]}
            </Link>
          ))}
        </div>
        <span className="label ml-auto" data-testid="archive-count">
          {entities.length} item{entities.length !== 1 ? "s" : ""}
        </span>
      </div>
      {entities.length === 0 ? (
        <div className="card mx-auto my-16 max-w-lg p-8 text-center">
          <p className="serif text-2xl">Nothing here yet.</p>
          <p className="mt-2 text-sm text-ink-2">Use the capture bar above: paste a link, type a film or a song, write a quote, or upload a photo of something you keep looking at.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {entities.map((e) => (
            <EntityCard key={e.id} e={e} />
          ))}
        </div>
      )}
    </div>
  );
}
