import { withUser } from "@/lib/api";
import { listEntities } from "@/lib/services/workspace";

export async function GET(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? undefined;
    const kind = url.searchParams.get("kind") ?? undefined;
    const includeFactNodes = url.searchParams.get("facts") === "1";
    const entities = await listEntities(user.workspaceId, { q, kind, includeFactNodes, picksOnly: url.searchParams.get("picks") === "1", limit: 400 });
    return { entities };
  });
}
