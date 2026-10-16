import { withUser } from "@/lib/api";
import { providerCards } from "@/lib/connect";
import { tokenKeyConfigured } from "@/lib/connect/crypto";

/** Providers with their real state for this workspace (never tokens). */
export async function GET() {
  return withUser(async (user) => ({ providers: await providerCards(user.workspaceId), tokenKeyConfigured: tokenKeyConfigured(), mock: process.env.MOTIVE_MOCK_OAUTH === "1" }));
}
