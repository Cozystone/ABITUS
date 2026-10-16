/**
 * Object storage abstraction. Default: local filesystem under ./data/uploads (served through /api/files/[...key]).
 * An S3-compatible adapter can be plugged in by setting STORAGE_DRIVER=s3 (see s3.ts stub).
 */
import fs from "node:fs/promises";
import path from "node:path";

export interface StorageAdapter {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<{ data: Buffer; contentType: string } | null>;
  delete(key: string): Promise<void>;
  /** Public URL the browser can load. */
  publicUrl(key: string): string;
}

function safeKey(key: string): string {
  const norm = key.replace(/\\/g, "/");
  if (norm.includes("..") || norm.startsWith("/")) throw new Error("Invalid storage key");
  return norm;
}

class FsStorage implements StorageAdapter {
  constructor(private root: string) {}

  private resolve(key: string) {
    return path.join(this.root, safeKey(key));
  }

  async put(key: string, data: Buffer, contentType: string): Promise<void> {
    const file = this.resolve(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, data);
    await fs.writeFile(file + ".meta.json", JSON.stringify({ contentType }));
  }

  async get(key: string) {
    const file = this.resolve(key);
    try {
      const [data, meta] = await Promise.all([fs.readFile(file), fs.readFile(file + ".meta.json", "utf8").catch(() => "{}")]);
      const contentType = (JSON.parse(meta).contentType as string) || "application/octet-stream";
      return { data, contentType };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const file = this.resolve(key);
    await fs.rm(file, { force: true });
    await fs.rm(file + ".meta.json", { force: true });
  }

  publicUrl(key: string): string {
    return `/api/files/${safeKey(key)}`;
  }
}

let instance: StorageAdapter | undefined;

export function getStorage(): StorageAdapter {
  if (instance) return instance;
  const driver = process.env.STORAGE_DRIVER ?? (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID || process.env.VERCEL ? "blob" : "fs");
  if (driver === "blob") {
    // Lazy require keeps the fs path free of the SDK; VercelBlobStorage dynamically imports @vercel/blob.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { VercelBlobStorage } = require("./blob") as typeof import("./blob");
    instance = new VercelBlobStorage();
    return instance;
  }
  if (driver === "s3") {
    throw new Error("STORAGE_DRIVER=s3 is declared but the S3 adapter is not configured in this build. Use fs or blob.");
  }
  const root = process.env.MOTIVE_DATA_DIR
    ? path.resolve(process.env.MOTIVE_DATA_DIR, "uploads")
    : path.resolve(process.cwd(), "data", "uploads");
  instance = new FsStorage(root);
  return instance;
}
