import { withUser, ApiError } from "@/lib/api";
import { storeImage, MAX_UPLOAD_BYTES } from "@/lib/media";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { getStorage } from "@/lib/storage";
import { applyCanvasBatch, ensureDefaultCanvas } from "@/lib/services/workspace";
import { embedEntity } from "@/lib/ai/embeddings";

export async function POST(req: Request) {
  return withUser(async (user) => {
    const form = await req.formData().catch(() => {
      throw new ApiError(400, "Expected multipart form data");
    });
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Missing file");
    if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, "File too large (max 25 MB)");
    const title = (form.get("title") as string | null)?.trim() || file.name.replace(/\.[a-z0-9]+$/i, "");
    const note = (form.get("note") as string | null)?.trim() || null;
    const placeOnCanvas = form.get("placeOnCanvas") === "true";
    const buf = Buffer.from(await file.arrayBuffer());
    const stored = await storeImage(buf, user.workspaceId);
    const db = await getDb();
    const [source] = await db
      .insert(schema.sources)
      .values({ id: newId("src"), workspaceId: user.workspaceId, kind: "upload", provider: "upload", title: file.name, fileKey: stored.fileKey, mime: stored.mime, width: stored.width, height: stored.height, sha256: stored.sha256 })
      .returning();
    const storage = getStorage();
    const [entity] = await db
      .insert(schema.entities)
      .values({
        id: newId("ent"),
        workspaceId: user.workspaceId,
        kind: "image",
        title,
        description: note,
        externalIds: { sha256: stored.sha256 },
        attributes: { width: stored.width, height: stored.height, mime: stored.mime, dominantColor: stored.dominantColor, thumbKey: stored.thumbKey, displayKey: stored.displayKey },
        tags: stored.dominantColor ? [stored.dominantColor] : [],
        primarySourceId: source.id,
        coverFileKey: stored.displayKey,
        coverUrl: storage.publicUrl(stored.displayKey),
      })
      .returning();
    await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId: user.workspaceId, entityId: entity.id, kind: "saved" });
    await embedEntity(entity).catch(() => {});
    let placed: { canvasId: string; objectId: string } | null = null;
    if (placeOnCanvas) {
      const canvas = await ensureDefaultCanvas(user.workspaceId);
      const objectId = newId("obj");
      const ratio = stored.height / stored.width;
      await applyCanvasBatch(user.workspaceId, canvas.id, {
        creates: [{ id: objectId, canvasId: canvas.id, entityId: entity.id, kind: "entity", x: Math.random() * 600, y: Math.random() * 400, w: 280, h: Math.round(280 * ratio) + 48, rotation: 0, zIndex: 0, parentId: null, props: {} }],
      });
      placed = { canvasId: canvas.id, objectId };
    }
    return { entity, source, placed };
  });
}
