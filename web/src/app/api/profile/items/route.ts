import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { setProfileItem, getProfile } from "@/lib/profile";

const Body = z.object({ entityId: z.string().min(1), on: z.boolean() });

export async function POST(req: Request) {
  return withUser(async (user) => {
    const { entityId, on } = await parseJson(req, Body);
    const db = await getDb();
    const [e] = await db.select({ id: schema.entities.id }).from(schema.entities).where(and(eq(schema.entities.id, entityId), eq(schema.entities.workspaceId, user.workspaceId))).limit(1);
    if (!e) throw new ApiError(404, "No such item");
    await setProfileItem(user.workspaceId, entityId, on);
    return getProfile(user.workspaceId);
  });
}
