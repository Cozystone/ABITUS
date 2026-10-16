import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";

const Patch = z.object({ status: z.enum(["proposed", "accepted", "rejected"]) });

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const { status } = await parseJson(req, Patch);
    const db = await getDb();
    const [rel] = await db.update(schema.relations).set({ status }).where(and(eq(schema.relations.id, id), eq(schema.relations.workspaceId, user.workspaceId))).returning();
    if (!rel) throw new ApiError(404, "Not found");
    return { relation: rel };
  });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const db = await getDb();
    await db.delete(schema.relations).where(and(eq(schema.relations.id, id), eq(schema.relations.workspaceId, user.workspaceId)));
    return { ok: true };
  });
}
