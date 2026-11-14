import { requireUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n-server";
import { DiscoverPanel } from "@/components/DiscoverPanel";
import { recentRecommendations } from "@/lib/services/discover";
import type { EntityCandidate } from "@/lib/providers/types";

export const dynamic = "force-dynamic";

export default async function DiscoverPage() {
  const user = await requireUser();
  const recent = (await recentRecommendations(user.workspaceId, 18)).map((r) => ({ id: r.id, candidate: r.candidate as unknown as EntityCandidate }));
  const ko = (await getLocale()) === "ko";
  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 md:px-8" data-testid="discover">
      <h1 className="t-display">{ko ? "발견하기" : "Discover"}</h1>
      <div className="mt-5">
        <DiscoverPanel initialItems={recent} />
      </div>
    </div>
  );
}
