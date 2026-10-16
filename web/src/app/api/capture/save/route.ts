import { z } from "zod";
import { withUser, parseJson } from "@/lib/api";
import { saveCandidate } from "@/lib/capture";
import { ENTITY_KINDS } from "@/lib/db/schema";
import { applyCanvasBatch, ensureDefaultCanvas } from "@/lib/services/workspace";
import { newId } from "@/lib/ids";

const Candidate = z.object({
  kind: z.enum(ENTITY_KINDS),
  title: z.string().min(1).max(300),
  subtitle: z.string().max(300).optional(),
  description: z.string().max(5000).optional(),
  year: z.number().int().optional(),
  externalIds: z.record(z.string(), z.string()).default({}),
  attributes: z.record(z.string(), z.unknown()).default({}),
  tags: z.array(z.string()).optional(),
  coverUrl: z.string().url().optional(),
  provider: z.string(),
  providerUrl: z.string().optional(),
  confidence: z.number().min(0).max(1).default(0.5),
  worldFacts: z
    .array(z.object({ predicate: z.string(), objectTitle: z.string(), objectKind: z.enum(ENTITY_KINDS), objectExternalIds: z.record(z.string(), z.string()).optional() }))
    .optional(),
});

const Body = z.object({
  candidate: Candidate,
  rawInput: z.string().optional(),
  placeOnCanvas: z.boolean().default(false),
  canvasId: z.string().optional(),
  at: z.object({ x: z.number(), y: z.number() }).optional(),
});

export async function POST(req: Request) {
  return withUser(async (user) => {
    const body = await parseJson(req, Body);
    const result = await saveCandidate(user.workspaceId, body.candidate, { rawInput: body.rawInput });
    let placed: { canvasId: string; objectId: string } | null = null;
    if (body.placeOnCanvas) {
      const canvas = body.canvasId ? { id: body.canvasId } : await ensureDefaultCanvas(user.workspaceId);
      const objectId = newId("obj");
      const isText = body.candidate.kind === "text" || body.candidate.kind === "note";
      await applyCanvasBatch(user.workspaceId, canvas.id, {
        creates: [{ id: objectId, canvasId: canvas.id, entityId: result.entity.id, kind: "entity", x: body.at?.x ?? Math.random() * 600, y: body.at?.y ?? Math.random() * 400, w: isText ? 320 : 240, h: isText ? 200 : 280, rotation: 0, zIndex: 0, parentId: null, props: {} }],
      });
      placed = { canvasId: canvas.id, objectId };
    }
    return { entity: result.entity, source: result.source, worldRelations: result.worldRelations, placed };
  });
}
