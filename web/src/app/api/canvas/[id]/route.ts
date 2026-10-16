import { z } from "zod";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getCanvas, applyCanvasBatch } from "@/lib/services/workspace";

const ObjectCreate = z.object({
  id: z.string(),
  entityId: z.string().nullable(),
  kind: z.enum(["entity", "note", "group", "section", "connector"]),
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  rotation: z.number().default(0),
  zIndex: z.number().int().default(0),
  parentId: z.string().nullable().default(null),
  props: z.record(z.string(), z.unknown()).default({}),
});

const Batch = z.object({
  creates: z.array(ObjectCreate).max(500).optional(),
  patches: z
    .array(
      z.object({
        id: z.string(),
        x: z.number().optional(),
        y: z.number().optional(),
        w: z.number().positive().optional(),
        h: z.number().positive().optional(),
        rotation: z.number().optional(),
        zIndex: z.number().int().optional(),
        parentId: z.string().nullable().optional(),
        props: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .max(2000)
    .optional(),
  deletes: z.array(z.string()).max(2000).optional(),
  camera: z.object({ x: z.number(), y: z.number(), z: z.number().positive() }).optional(),
});

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const data = await getCanvas(user.workspaceId, id);
    if (!data) throw new ApiError(404, "Canvas not found");
    return data;
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    const batch = await parseJson(req, Batch);
    return applyCanvasBatch(user.workspaceId, id, { ...batch, creates: (batch.creates ?? []).map((c) => ({ ...c, canvasId: id })) });
  });
}
