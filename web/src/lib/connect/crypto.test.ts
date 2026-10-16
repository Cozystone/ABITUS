import { describe, it, expect, beforeAll } from "vitest";
import { randomBytes } from "node:crypto";
import { encryptSecret, decryptSecret, tokenKey, signValue, verifyValue, sha256Hex } from "./crypto";

beforeAll(() => {
  process.env.MOTIVE_TOKEN_KEY = randomBytes(32).toString("base64");
});

describe("token encryption (AES-256-GCM)", () => {
  it("round-trips and never repeats a ciphertext", () => {
    const a = encryptSecret("BQDx-access-token-🙂");
    const b = encryptSecret("BQDx-access-token-🙂");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1.")).toBe(true);
    expect(decryptSecret(a)).toBe("BQDx-access-token-🙂");
    expect(decryptSecret(b)).toBe("BQDx-access-token-🙂");
  });

  it("rejects tampered ciphertext and a wrong key", () => {
    const enc = encryptSecret("secret");
    const body = Buffer.from(enc.slice(3), "base64url");
    body[body.length - 1] ^= 0x01;
    expect(() => decryptSecret("v1." + body.toString("base64url"))).toThrow();
    expect(() => decryptSecret(enc, randomBytes(32))).toThrow();
    expect(() => decryptSecret("v0.abc")).toThrow(/format/);
  });

  it("reads hex and base64 keys and switches when the env changes", () => {
    const hex = randomBytes(32).toString("hex");
    process.env.MOTIVE_TOKEN_KEY = hex;
    expect(tokenKey().toString("hex")).toBe(hex);
    const enc = encryptSecret("x");
    process.env.MOTIVE_TOKEN_KEY = randomBytes(32).toString("base64");
    expect(() => decryptSecret(enc)).toThrow();
    process.env.MOTIVE_TOKEN_KEY = hex;
    expect(decryptSecret(enc)).toBe("x");
  });

  it("refuses a short key", () => {
    process.env.MOTIVE_TOKEN_KEY = "tooshort";
    expect(() => tokenKey()).toThrow(/32 bytes/);
    process.env.MOTIVE_TOKEN_KEY = randomBytes(32).toString("base64");
  });
});

describe("signed values + sha256", () => {
  it("verifies its own signature and rejects edits", () => {
    const s = signValue('{"challenge":"abc"}');
    expect(verifyValue(s)).toBe('{"challenge":"abc"}');
    expect(verifyValue(s.slice(0, -2) + "zz")).toBeNull();
    expect(verifyValue("nodot")).toBeNull();
  });
  it("hashes deterministically", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
