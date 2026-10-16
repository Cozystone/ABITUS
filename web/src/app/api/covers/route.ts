import { withUser } from "@/lib/api";
import { backfillCovers } from "@/lib/media/cover-cache";

/** Cache every remote cover in the workspace into local storage. `?retry=1` retries covers that failed before. */
export async function POST(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    const r = await backfillCovers(user.workspaceId, { retryFailed: url.searchParams.get("retry") === "1" });
    return { scanned: r.scanned, cached: r.cached, skipped: r.skipped, failed: r.failed, failures: r.results.filter((x) => x.status === "failed") };
  });
}
