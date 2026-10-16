/** PKCE (RFC 7636, S256) and opaque state values for the authorization-code flow. Pure; unit-tested. */
import { createHash, randomBytes } from "node:crypto";

export function generateCodeVerifier(bytes = 48): string {
  // 48 random bytes become 64 base64url chars, within the 43-128 char range the RFC requires.
  return randomBytes(bytes).toString("base64url");
}

export function codeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

export function verifyChallenge(verifier: string, challenge: string): boolean {
  return codeChallenge(verifier) === challenge;
}

export function randomState(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}
