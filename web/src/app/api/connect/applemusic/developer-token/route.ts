import { withUser, ApiError } from "@/lib/api";
import { applemusic, developerToken } from "@/lib/connect/providers/applemusic";

/** Short-lived ES256 developer token for MusicKit JS (12 h). Needs the paid Apple Developer Program credentials. */
export async function GET() {
  return withUser(async () => {
    if (applemusic.status() !== "ready") throw new ApiError(503, `Set ${applemusic.envVars.join(", ")} to enable Apple Music`);
    try {
      return { token: await developerToken(), expiresInSec: 12 * 3600 };
    } catch (e) {
      throw new ApiError(500, `Could not sign the developer token: ${(e as Error).message.slice(0, 200)}`);
    }
  });
}
