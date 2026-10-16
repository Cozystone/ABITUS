import { withUser, ApiError } from "@/lib/api";
import { disconnectAccount, isProviderId } from "@/lib/connect";

/** Disconnect: revoke remotely where supported, delete the tokens, mark the row revoked. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ provider: string }> }) {
  return withUser(async (user) => {
    const { provider } = await ctx.params;
    if (!isProviderId(provider)) throw new ApiError(404, "Unknown provider");
    const account = await disconnectAccount(user.workspaceId, provider);
    if (!account) throw new ApiError(404, "Not connected");
    return { account };
  });
}
