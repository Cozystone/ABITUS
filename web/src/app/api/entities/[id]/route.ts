import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { getEntity, listRelations } from "@/lib/services/workspace";
import { listImpressions } from "@/lib/impressions";
import { getProfile } from "@/lib/profile";

const Patch = z.object({
  title: z.string().min(1).max(300).optional(),
  subtitle: z.string().max(300).nullable().optional(),
  description: z.string().max(10000).nullable().optional(),
  year: z.number().int().nullable().optional(),
  tags: z.array(z.string().max(60)).max(40).optional(),
  privacy: z.enum(["private", "excluded_from_ai"]).optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const entity = await getEntity(user.workspaceId, id);
    if (!entity) throw new ApiError(404, "Not found");
    const relations = await listRelations(user.workspaceId, [id]);
    const db = await getDb();
    const ids = [...new Set(relations.flatMap((r) => [r.fromEntityId, r.toEntityId]))];
    const neighbors = ids.length ? await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, user.workspaceId))).then((rows) => rows.filter((r) => ids.includes(r.id))) : [];
    const source = entity.primarySourceId ? (await db.select().from(schema.sources).where(eq(schema.sources.id, entity.primarySourceId)).limit(1))[0] ?? null : null;
    return { entity, relations, neighbors, source, impressions: await listImpressions(user.workspaceId, id), onProfile: (await getProfile(user.workspaceId)).itemIds.includes(id) };
  });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const patch = await parseJson(req, Patch);
    const db = await getDb();
    const [row] = await db
      .update(schema.entities)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(schema.entities.id, id), eq(schema.entities.workspaceId, user.workspaceId)))
      .returning();
    if (!row) throw new ApiError(404, "Not found");
    return { entity: row };
  });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const db = await getDb();
    const res = await db.delete(schema.entities).where(and(eq(schema.entities.id, id), eq(schema.entities.workspaceId, user.workspaceId))).returning({ id: schema.entities.id });
    if (!res.length) throw new ApiError(404, "Not found");
    return { ok: true };
  });
}
