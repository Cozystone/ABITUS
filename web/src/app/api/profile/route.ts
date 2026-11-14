import { z } from "zod";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getProfile, saveProfile } from "@/lib/profile";

export async function GET() {
  return withUser(async (user) => getProfile(user.workspaceId));
}

const Body = z.object({ handle: z.string().min(1).max(40), bio: z.string().max(160).nullable().optional(), isPublic: z.boolean() });

export async function PUT(req: Request) {
  return withUser(async (user) => {
    const r = await saveProfile(user.workspaceId, await parseJson(req, Body));
    if (!r.ok) throw new ApiError(r.problem === "taken" ? 409 : 400, r.problem);
    return getProfile(user.workspaceId);
  });
}
