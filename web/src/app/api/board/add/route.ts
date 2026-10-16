import { z } from "zod";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getEntity, ensureDefaultCanvas, applyCanvasBatch } from "@/lib/services/workspace";
import { newId } from "@/lib/ids";

const Body = z.object({ entityId: z.string(), canvasId: z.string().optional() });

/** Place an archived item on the board (default canvas) at a loose position; the user arranges it later. */
export async function POST(req: Request) {
  return withUser(async (user) => {
    const { entityId, canvasId } = await parseJson(req, Body);
    const e = await getEntity(user.workspaceId, entityId);
    if (!e) throw new ApiError(404, "Not found");
    const canvas = canvasId ? { id: canvasId } : await ensureDefaultCanvas(user.workspaceId);
    const isText = e.kind === "text" || e.kind === "note";
    const objectId = newId("obj");
    await applyCanvasBatch(user.workspaceId, canvas.id, {
      creates: [{ id: objectId, canvasId: canvas.id, entityId, kind: "entity", x: 80 + Math.random() * 500, y: 80 + Math.random() * 300, w: isText ? 320 : 240, h: isText ? 200 : 280, rotation: 0, zIndex: 0, parentId: null, props: {} }],
    });
    return { canvasId: canvas.id, objectId };
  });
}
