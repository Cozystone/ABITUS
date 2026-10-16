import { withUser, ApiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { getStorage } from "@/lib/storage";
import { storeImage } from "@/lib/media";
import { embedEntity } from "@/lib/ai/embeddings";
import { getValidTokens, patchMeta } from "@/lib/connect";
import { existingExternalIds } from "@/lib/import/from-candidates";
import { deletePickerSession, downloadPickedBytes, getPickerSession, listPickedMediaItems, pickedItemToCandidate, PROVIDER } from "@/lib/connect/providers/googlephotos";

const inFlight = new Set<string>();

/**
 * Poll a picker session. Until the user finishes picking: { status: "waiting" }. Afterwards the picked items are
 * downloaded (baseUrl + "=d", Authorization header), stored through storeImage and saved as image entities with
 * provider "import:googlephotos"; the session is then deleted on Google's side.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ sessionId: string }> }) {
  return withUser(async (user) => {
    const { sessionId } = await ctx.params;
    const { account, tokens } = await getValidTokens(user.workspaceId, "googlephotos").catch((e) => {
      throw new ApiError(409, (e as Error).message);
    });
    const session = await getPickerSession(tokens.accessToken, sessionId).catch((e) => {
      throw new ApiError(502, `Google Photos: ${(e as Error).message}`);
    });
    if (!session.mediaItemsSet) return { status: "waiting" as const, sessionId };
    if (inFlight.has(sessionId)) return { status: "importing" as const, sessionId };
    inFlight.add(sessionId);
    try {
      const items = await listPickedMediaItems(tokens.accessToken, sessionId);
      const known = await existingExternalIds(user.workspaceId, "googlephotos");
      const db = await getDb();
      const storage = getStorage();
      let created = 0, duplicates = 0, failed = 0, skipped = 0;
      const errors: string[] = [];
      for (const item of items) {
        const cand = pickedItemToCandidate(item);
        if (!cand) {
          skipped++;
          continue;
        }
        if (known.has(item.id)) {
          duplicates++;
          continue;
        }
        try {
          const buf = await downloadPickedBytes(tokens.accessToken, item.mediaFile!.baseUrl);
          const stored = await storeImage(buf, user.workspaceId);
          const [source] = await db
            .insert(schema.sources)
            .values({ id: newId("src"), workspaceId: user.workspaceId, kind: "api", provider: PROVIDER, title: cand.title, fileKey: stored.fileKey, mime: stored.mime, width: stored.width, height: stored.height, sha256: stored.sha256, raw: { candidate: cand as unknown as Record<string, unknown>, pickerSessionId: sessionId } })
            .returning();
          const [entity] = await db
            .insert(schema.entities)
            .values({
              id: newId("ent"),
              workspaceId: user.workspaceId,
              kind: "image",
              title: cand.title,
              externalIds: { ...cand.externalIds, sha256: stored.sha256 },
              attributes: { ...cand.attributes, width: stored.width, height: stored.height, mime: stored.mime, dominantColor: stored.dominantColor, thumbKey: stored.thumbKey, displayKey: stored.displayKey },
              tags: stored.dominantColor ? [stored.dominantColor] : [],
              primarySourceId: source.id,
              coverFileKey: stored.displayKey,
              coverUrl: storage.publicUrl(stored.displayKey),
            })
            .returning();
          await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId: user.workspaceId, entityId: entity.id, kind: "saved" });
          await embedEntity(entity).catch(() => {});
          known.add(item.id);
          created++;
        } catch (e) {
          failed++;
          errors.push(`${cand.title}: ${(e as Error).message.slice(0, 160)}`);
        }
      }
      await deletePickerSession(tokens.accessToken, sessionId);
      const summary = { at: new Date().toISOString(), jobId: null, fetched: items.length, new: created, duplicates, stats: { picked: items.length, created, duplicates, failed, skipped } };
      await patchMeta(account.id, { lastSync: summary, pickerSession: null }, { lastSyncAt: new Date(), lastError: errors[0] ?? null });
      return { status: "done" as const, sessionId, picked: items.length, created, duplicates, failed, skipped, errors: errors.slice(0, 10) };
    } finally {
      inFlight.delete(sessionId);
    }
  });
}
