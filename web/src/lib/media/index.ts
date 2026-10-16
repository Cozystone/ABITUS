/**
 * Image ingestion: validate, sniff, compute sha256, produce named variants (Are.na-style: thumb / display)
 * and store original + variants through the StorageAdapter.
 */
import { createHash } from "node:crypto";
import sharp from "sharp";
import { getStorage } from "@/lib/storage";
import { newId } from "@/lib/ids";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export interface StoredImage {
  fileKey: string;
  thumbKey: string;
  displayKey: string;
  width: number;
  height: number;
  mime: string;
  sha256: string;
  dominantColor: string | null;
}

function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString("ascii") === "PNG") return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.subarray(0, 6).toString("ascii") === "GIF87a" || buf.subarray(0, 6).toString("ascii") === "GIF89a") return "image/gif";
  if (buf.subarray(4, 12).toString("ascii").includes("ftypavif")) return "image/avif";
  return null;
}

export async function storeImage(buf: Buffer, workspaceId: string): Promise<StoredImage> {
  if (buf.length > MAX_UPLOAD_BYTES) throw new Error("File exceeds 25 MB limit");
  const mime = sniffMime(buf);
  if (!mime || !ALLOWED.has(mime)) throw new Error("Unsupported or unrecognized image format");
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const img = sharp(buf, { animated: false }).rotate();
  const meta = await img.metadata();
  if (!meta.width || !meta.height) throw new Error("Could not read image dimensions");
  const base = `${workspaceId}/${newId("img")}`;
  const ext = mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
  const fileKey = `${base}/original.${ext}`;
  const thumbKey = `${base}/thumb.webp`;
  const displayKey = `${base}/display.webp`;
  const [thumb, display, stats] = await Promise.all([
    sharp(buf).rotate().resize({ width: 400, height: 400, fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(),
    sharp(buf).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(),
    sharp(buf).stats().catch(() => null),
  ]);
  const storage = getStorage();
  await Promise.all([
    storage.put(fileKey, buf, mime),
    storage.put(thumbKey, thumb, "image/webp"),
    storage.put(displayKey, display, "image/webp"),
  ]);
  const dom = stats?.dominant;
  const dominantColor = dom ? `#${[dom.r, dom.g, dom.b].map((v) => v.toString(16).padStart(2, "0")).join("")}` : null;
  return { fileKey, thumbKey, displayKey, width: meta.width, height: meta.height, mime, sha256, dominantColor };
}
