import { z } from "zod";
import { withUser, ApiError, parseJson } from "@/lib/api";
import { accountView, saveConnection } from "@/lib/connect";
import { applemusic, developerToken, USER_TOKEN_TTL_MS } from "@/lib/connect/providers/applemusic";
import { providerJson } from "@/lib/connect/types";

const Body = z.object({ musicUserToken: z.string().min(10).max(4096) });

/** Store the Music User Token obtained by MusicKit JS (validated with one storefront call), encrypted at rest. */
export async function POST(req: Request) {
  return withUser(async (user) => {
    if (applemusic.status() !== "ready") throw new ApiError(503, `Set ${applemusic.envVars.join(", ")} to enable Apple Music`);
    const { musicUserToken } = await parseJson(req, Body);
    const dev = await developerToken();
    const sf = await providerJson<{ data?: { id: string; attributes?: { name?: string } }[] }>("https://api.music.apple.com/v1/me/storefront", { headers: { Authorization: `Bearer ${dev}`, "Music-User-Token": musicUserToken } }).catch((e) => {
      throw new ApiError(400, `Apple Music rejected the user token: ${(e as Error).message.slice(0, 200)}`);
    });
    const storefront = sf.data?.[0];
    const row = await saveConnection(user.workspaceId, "applemusic", {
      accessToken: musicUserToken,
      expiresAt: Date.now() + USER_TOKEN_TTL_MS,
      scopes: ["library"],
      externalUserId: storefront?.id,
      displayName: storefront?.attributes?.name ? `Apple Music (${storefront.attributes.name})` : "Apple Music",
    });
    return { account: accountView(row) };
  });
}
