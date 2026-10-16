/**
 * Secrets at rest for connected accounts: AES-256-GCM with a key from MOTIVE_TOKEN_KEY (32 bytes, base64 or hex).
 * In development a key derived from a constant is used when the variable is missing (warned once); in production the
 * variable is mandatory. Ciphertext format: "v1." + base64url(iv(12) || tag(16) || ciphertext). Tokens never leave the
 * server: route handlers return account views without the encrypted columns.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

const PREFIX = "v1.";
const DEV_SEED = "motive-dev-token-key-not-for-production";
let cached: { raw: string | undefined; key: Buffer } | null = null;
let warned = false;

function parseKey(raw: string): Buffer {
  const s = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(s)) return Buffer.from(s, "hex");
  const b = Buffer.from(s, "base64");
  if (b.length === 32) return b;
  throw new Error("MOTIVE_TOKEN_KEY must be 32 bytes encoded as base64 or hex");
}

/** The active key (cached per env value, so tests can switch it). */
export function tokenKey(): Buffer {
  const raw = process.env.MOTIVE_TOKEN_KEY;
  if (cached && cached.raw === raw) return cached.key;
  let key: Buffer;
  if (raw && raw.trim()) key = parseKey(raw);
  else if (process.env.NODE_ENV === "production") throw new Error("MOTIVE_TOKEN_KEY is required in production (32-byte base64 or hex)");
  else {
    if (!warned) {
      warned = true;
      console.warn("[connect] MOTIVE_TOKEN_KEY is not set: using a development-only key. Set it before storing real tokens.");
    }
    key = createHash("sha256").update(DEV_SEED).digest();
  }
  cached = { raw, key };
  return key;
}

export function tokenKeyConfigured(): boolean {
  return !!process.env.MOTIVE_TOKEN_KEY?.trim();
}

export function encryptSecret(plain: string, key: Buffer = tokenKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ct]).toString("base64url");
}

export function decryptSecret(enc: string, key: Buffer = tokenKey()): string {
  if (!enc.startsWith(PREFIX)) throw new Error("Unknown ciphertext format");
  const buf = Buffer.from(enc.slice(PREFIX.length), "base64url");
  if (buf.length < 28) throw new Error("Ciphertext too short");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

/** sha256 hex: AI access tokens store only this hash; sync jobs use it as a content digest. */
export function sha256Hex(s: string | Buffer): string {
  return createHash("sha256").update(s).digest("hex");
}

/** Keyed, tamper-evident opaque value (used by the mock authorization server for its codes). */
export function signValue(payload: string, key: Buffer = tokenKey()): string {
  const mac = createHash("sha256").update(key).update(".").update(payload).digest("base64url");
  return Buffer.from(payload, "utf8").toString("base64url") + "." + mac;
}

export function verifyValue(signed: string, key: Buffer = tokenKey()): string | null {
  const dot = signed.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = Buffer.from(signed.slice(0, dot), "base64url").toString("utf8");
  const mac = signed.slice(dot + 1);
  const expect = createHash("sha256").update(key).update(".").update(payload).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return payload;
}
