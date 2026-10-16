/**
 * Vercel Blob adapter (private store). Files are addressed by the same workspace-scoped key as the fs adapter and
 * served through /api/files, which checks the caller's workspace before streaming the private blob.
 */
import type { StorageAdapter } from "./index";

export class VercelBlobStorage implements StorageAdapter {
  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    const { put } = await import("@vercel/blob");
    await put(key, data, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
  }

  async get(key: string): Promise<{ data: Buffer; contentType: string } | null> {
    const { get } = await import("@vercel/blob");
    const res = await get(key, { access: "private" });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const data = Buffer.from(await new Response(res.stream).arrayBuffer());
    return { data, contentType: res.blob.contentType ?? "application/octet-stream" };
  }

  async delete(key: string): Promise<void> {
    const { del } = await import("@vercel/blob");
    await del(key).catch(() => {});
  }

  publicUrl(key: string): string {
    return `/api/files/${key}`;
  }
}
