import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { FACETS, setImpression } from "@/lib/impressions";

const Body = z.object({ entityId: z.string().min(1), facet: z.enum(FACETS), on: z.boolean().default(true) });

/** Toggle one impression facet on an item the caller owns. */
export async function POST(req: Request) {
  return withUser(async (user) => {
    const { entityId, facet, on } = await parseJson(req, Body);
    const db = await getDb();
    const [ent] = await db.select({ id: schema.entities.id }).from(schema.entities).where(and(eq(schema.entities.id, entityId), eq(schema.entities.workspaceId, user.workspaceId))).limit(1);
    if (!ent) throw new ApiError(404, "No such item");
    return { ok: true, impressions: await setImpression(user.workspaceId, entityId, facet, on) };
  });
}
