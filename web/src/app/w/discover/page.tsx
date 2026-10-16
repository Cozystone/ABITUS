import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { listEntities } from "@/lib/services/workspace";
import { DiscoverPanel } from "@/components/DiscoverPanel";
import { recentRecommendations } from "@/lib/services/discover";
import type { EntityCandidate } from "@/lib/providers/types";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const user = await requireUser();
  const all = await listEntities(user.workspaceId, { limit: 400, includeFactNodes: true });
  const titles = Object.fromEntries(all.map((e) => [e.id, e.title]));
  const recent = (await recentRecommendations(user.workspaceId, 18))
    .filter((r) => r.status === "new")
    .map((r) => ({ id: r.id, mode: r.mode, candidate: r.candidate as unknown as EntityCandidate, reason: r.reason, evidence: r.evidence as { entityIds: string[]; detail: string }, provider: r.provider }));
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6" data-testid="discover">
      <h1 className="t-display">{(await getLocale()) === "ko" ? "발견하기" : "Discover"}</h1>
      <p className="t-body mt-2 max-w-2xl text-ink-2">
        Every suggestion comes from a real catalogue (MusicBrainz, Wikidata, TMDB when configured) and names the items in your archive it starts from. Nothing is
        invented; when a provider fails, the mode says so.
      </p>
      <div className="mt-5">
        <DiscoverPanel titles={titles} initialItems={recent} />
      </div>
    </div>
  );
}
