/**
 * OAuth transaction state: PKCE verifier + random state kept in an httpOnly cookie (encrypted with the token key),
 * 10-minute expiry, scoped to /api/connect. One in-flight authorisation per browser.
 */
import "server-only";
import { cookies } from "next/headers";
import { decryptSecret, encryptSecret } from "./crypto";

const COOKIE = "motive_oauth";
export const OAUTH_STATE_TTL_MS = 10 * 60_000;

export interface OAuthTransaction {
  provider: string;
  state: string;
  verifier: string;
  redirectUri: string;
  exp: number;
}

export async function setOAuthTransaction(tx: Omit<OAuthTransaction, "exp">): Promise<void> {
  const jar = await cookies();
  const exp = Date.now() + OAUTH_STATE_TTL_MS;
  jar.set(COOKIE, encryptSecret(JSON.stringify({ ...tx, exp })), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/connect",
    maxAge: OAUTH_STATE_TTL_MS / 1000,
  });
}

export async function readOAuthTransaction(provider: string): Promise<OAuthTransaction | null> {
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const tx = JSON.parse(decryptSecret(raw)) as OAuthTransaction;
    if (tx.provider !== provider || tx.exp < Date.now()) return null;
    return tx;
  } catch {
    return null;
  }
}

export async function clearOAuthTransaction(): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE, "", { httpOnly: true, path: "/api/connect", maxAge: 0 });
}

/** The public origin for redirect URIs: MOTIVE_PUBLIC_ORIGIN, else the request's own origin (dev). */
export function publicOrigin(req: Request): string {
  const env = process.env.MOTIVE_PUBLIC_ORIGIN?.trim();
  if (env) return env.replace(/\/$/, "");
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}`;
}

export function redirectUriFor(req: Request, provider: string): string {
  return `${publicOrigin(req)}/api/connect/${provider}/callback`;
}
