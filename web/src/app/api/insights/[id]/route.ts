import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";

const Feedback = z.object({
  status: z.enum(["agreed", "partially_agreed", "rejected", "other_reason"]),
  userNote: z.string().max(1000).optional(),
});

/** User feedback on a hypothesis; reflected into the PERSONAL graph as taste signals on cited entities. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const body = await parseJson(req, Feedback);
    const db = await getDb();
    const [row] = await db
      .update(schema.hypotheses)
      .set({ status: body.status, userNote: body.userNote ?? null, updatedAt: new Date() })
      .where(and(eq(schema.hypotheses.id, id), eq(schema.hypotheses.workspaceId, user.workspaceId)))
      .returning();
    if (!row) throw new ApiError(404, "Not found");
    const weight = body.status === "agreed" ? 1 : body.status === "partially_agreed" ? 0.5 : body.status === "rejected" ? -0.5 : 0.25;
    const ids = [...new Set(row.evidence.flatMap((e) => e.entityIds))];
    if (ids.length) {
      await db.insert(schema.tasteSignals).values(ids.map((entityId) => ({ id: newId("sig"), workspaceId: user.workspaceId, entityId, kind: weight >= 0 ? ("liked" as const) : ("disliked" as const), weight: Math.abs(weight) })));
    }
    return { hypothesis: row };
  });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const db = await getDb();
    await db.delete(schema.hypotheses).where(and(eq(schema.hypotheses.id, id), eq(schema.hypotheses.workspaceId, user.workspaceId)));
    return { ok: true };
  });
}
