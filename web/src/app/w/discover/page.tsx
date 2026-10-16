import { requireUser } from "@/lib/auth";
import { listEntities } from "@/lib/services/workspace";
import { DiscoverPanel } from "@/components/DiscoverPanel";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const user = await requireUser();
  const all = await listEntities(user.workspaceId, { limit: 400, includeFactNodes: true });
  const titles = Object.fromEntries(all.map((e) => [e.id, e.title]));
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="serif text-3xl">Discover</h1>
      <p className="mt-1 max-w-2xl text-sm text-ink-2">
        Every suggestion comes from a real catalogue (MusicBrainz, Wikidata, TMDB when configured) and names the items in your archive it starts from. Nothing is
        invented; when a provider fails, the mode says so.
      </p>
      <div className="mt-5">
        <DiscoverPanel titles={titles} />
      </div>
    </div>
  );
}
