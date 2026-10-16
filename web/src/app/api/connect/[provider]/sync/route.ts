import { withUser, ApiError } from "@/lib/api";
import { isProviderId, runSync } from "@/lib/connect";

/** Fetch the library and queue an import job; the response carries the job id so the client can poll /api/import/[id]. */
export async function POST(_req: Request, ctx: { params: Promise<{ provider: string }> }) {
  return withUser(async (user) => {
    const { provider } = await ctx.params;
    if (!isProviderId(provider)) throw new ApiError(404, "Unknown provider");
    if (provider === "googlephotos") throw new ApiError(400, "Google Photos imports go through the picker (POST /api/connect/googlephotos/picker)");
    try {
      return await runSync(user.workspaceId, provider);
    } catch (e) {
      const msg = (e as Error).message;
      throw new ApiError(/not connected|expired|reconnect/i.test(msg) ? 409 : 502, msg);
    }
  });
}
