import { withUser } from "@/lib/api";
import { backfillEmbeddings, similarityCandidates } from "@/lib/ai/embeddings";
import { getEmbeddingProvider } from "@/lib/ai/providers";

/** Embed all entities in the workspace that lack a vector for the current model. */
export async function POST() {
  return withUser(async (user) => backfillEmbeddings(user.workspaceId));
}

/** Preview similarity candidates without persisting them. */
export async function GET() {
  return withUser(async (user) => {
    const p = await getEmbeddingProvider();
    return { provider: p.id, model: p.model, candidates: p.id === "none" ? [] : await similarityCandidates(user.workspaceId) };
  });
}
