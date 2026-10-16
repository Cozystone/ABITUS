import { z } from "zod";
import { withUser, parseJson } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";

const Body = z.object({
  entityId: z.string().nullable().optional(),
  note: z.string().min(1).max(2000),
  reaction: z.enum(["loved", "liked", "neutral", "disliked"]).optional(),
  happenedAt: z.string().datetime().optional(),
});

export async function POST(req: Request) {
  return withUser(async (user) => {
    const body = await parseJson(req, Body);
    const db = await getDb();
    const [exp] = await db
      .insert(schema.experiences)
      .values({ id: newId("exp"), workspaceId: user.workspaceId, entityId: body.entityId ?? null, note: body.note, reaction: body.reaction ?? null, happenedAt: body.happenedAt ? new Date(body.happenedAt) : new Date() })
      .returning();
    if (body.entityId) {
      const weight = body.reaction === "loved" ? 1.5 : body.reaction === "liked" ? 1 : body.reaction === "disliked" ? -1 : 0.3;
      await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId: user.workspaceId, entityId: body.entityId, kind: "experienced", weight });
    }
    return { experience: exp };
  });
}
