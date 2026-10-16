import { withUser, ApiError } from "@/lib/api";
import { getValidTokens, patchMeta } from "@/lib/connect";
import { createPickerSession } from "@/lib/connect/providers/googlephotos";

/** Open a Google Photos picker session; the page opens `pickerUri` in a new tab and polls the session. */
export async function POST() {
  return withUser(async (user) => {
    const { account, tokens } = await getValidTokens(user.workspaceId, "googlephotos").catch((e) => {
      throw new ApiError(409, (e as Error).message);
    });
    const session = await createPickerSession(tokens.accessToken).catch((e) => {
      throw new ApiError(502, `Google Photos: ${(e as Error).message}`);
    });
    await patchMeta(account.id, { pickerSession: { id: session.id, createdAt: new Date().toISOString() } });
    const pollMs = Math.max(2000, Math.round(parseFloat(session.pollingConfig?.pollInterval ?? "3s") * 1000) || 3000);
    return { sessionId: session.id, pickerUri: session.pickerUri, pollMs };
  });
}
