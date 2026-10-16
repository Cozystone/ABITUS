/**
 * Web Share Target endpoint (see research/rea/pwa-share-target/web-share-target-manifest.md).
 * The OS share sheet POSTs multipart form data here: title / text / url / files[]. Logged-in users get their share
 * saved immediately and land on the mobile capture screen; others are sent to login with the share held in a cookie
 * (text/url only; files cannot be retained across login, so the user is asked to share again).
 */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { storeImage, MAX_UPLOAD_BYTES } from "@/lib/media";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { getStorage } from "@/lib/storage";
import { resolveInput, saveCandidate } from "@/lib/capture";
import { applyCanvasBatch, ensureDefaultCanvas } from "@/lib/services/workspace";

async function placeOnCanvas(workspaceId: string, entityId: string, isText: boolean, ratio = 1) {
  const canvas = await ensureDefaultCanvas(workspaceId);
  const objectId = newId("obj");
  await applyCanvasBatch(workspaceId, canvas.id, {
    creates: [{ id: objectId, canvasId: canvas.id, entityId, kind: "entity", x: Math.random() * 600, y: Math.random() * 400, w: isText ? 320 : 280, h: isText ? 200 : Math.round(280 * ratio) + 48, rotation: 0, zIndex: 0, parentId: null, props: {} }],
  });
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const form = await req.formData().catch(() => null);
  const title = (form?.get("title") as string | null)?.trim() || "";
  const text = (form?.get("text") as string | null)?.trim() || "";
  const sharedUrl = (form?.get("url") as string | null)?.trim() || "";
  const files = (form?.getAll("files") ?? []).filter((f): f is File => f instanceof File && f.size > 0);
  const user = await getCurrentUser();
  if (!user) {
    const jar = await cookies();
    const pending = sharedUrl || (/^https?:\/\/\S+$/.test(text) ? text : "") || [title, text].filter(Boolean).join("\n");
    if (pending) jar.set("motive_pending_share", pending.slice(0, 2000), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 });
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent("/m/capture")}${files.length ? "&shareAgain=1" : ""}`, url.origin), 303);
  }
  const savedIds: string[] = [];
  const errors: string[] = [];
  const db = await getDb();
  const storage = getStorage();
  for (const f of files.slice(0, 10)) {
    try {
      if (f.size > MAX_UPLOAD_BYTES) throw new Error(`${f.name}: larger than 25 MB`);
      const buf = Buffer.from(await f.arrayBuffer());
      const stored = await storeImage(buf, user.workspaceId);
      const [source] = await db.insert(schema.sources).values({ id: newId("src"), workspaceId: user.workspaceId, kind: "upload", provider: "share", title: f.name, fileKey: stored.fileKey, mime: stored.mime, width: stored.width, height: stored.height, sha256: stored.sha256 }).returning();
      const [entity] = await db
        .insert(schema.entities)
        .values({
          id: newId("ent"),
          workspaceId: user.workspaceId,
          kind: "image",
          title: title || f.name.replace(/\.[a-z0-9]+$/i, "") || "Shared image",
          description: text || null,
          externalIds: { sha256: stored.sha256 },
          attributes: { width: stored.width, height: stored.height, mime: stored.mime, dominantColor: stored.dominantColor, thumbKey: stored.thumbKey, displayKey: stored.displayKey, sharedFrom: "share-target" },
          tags: stored.dominantColor ? [stored.dominantColor] : [],
          primarySourceId: source.id,
          coverFileKey: stored.displayKey,
          coverUrl: storage.publicUrl(stored.displayKey),
        })
        .returning();
      await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId: user.workspaceId, entityId: entity.id, kind: "saved" });
      await placeOnCanvas(user.workspaceId, entity.id, false, stored.height / stored.width);
      savedIds.push(entity.id);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  const link = sharedUrl || (/^https?:\/\/\S+$/.test(text) ? text : "");
  if (link) {
    try {
      const r = await resolveInput(link);
      const saved = await saveCandidate(user.workspaceId, { ...r.candidates[0], title: r.candidates[0].title === link && title ? title : r.candidates[0].title }, { rawInput: `share:${link}` });
      await placeOnCanvas(user.workspaceId, saved.entity.id, false);
      savedIds.push(saved.entity.id);
    } catch (e) {
      errors.push((e as Error).message);
    }
  } else if (!files.length && (text || title)) {
    try {
      const r = await resolveInput(text || title, "text");
      const saved = await saveCandidate(user.workspaceId, { ...r.candidates[0], title: title || r.candidates[0].title }, { rawInput: "share:text" });
      await placeOnCanvas(user.workspaceId, saved.entity.id, true);
      savedIds.push(saved.entity.id);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  const q = new URLSearchParams();
  if (savedIds.length) q.set("saved", savedIds.join(","));
  if (errors.length) q.set("error", errors.join("; ").slice(0, 300));
  return NextResponse.redirect(new URL(`/m/capture?${q.toString()}`, url.origin), 303);
}
