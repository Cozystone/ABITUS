import { withUser } from "@/lib/api";
import { enrichPending } from "@/lib/import";

/** Enrich a small batch of imported items through the catalogue providers (title must agree before merging). */
export async function POST(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    const limit = Math.min(25, Math.max(1, Number(url.searchParams.get("limit") ?? 10) || 10));
    return enrichPending(user.workspaceId, limit);
  });
}
