import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { sha256Hex } from "@/lib/connect/crypto";

export const issuer = new URL(process.env.NODE_ENV === "development" ? "http://localhost:3131" : process.env.MOTIVE_PUBLIC_ORIGIN || "https://motive-blue.vercel.app").origin;
export const resource = issuer + "/api/mcp";
export const clientId = "abitus-chatgpt";
export const callback = process.env.CHATGPT_REDIRECT_URI || "https://chatgpt.com/connector_platform_oauth_redirect";
export const oauthLifetime = 3600;
export const oauthPrefix = "mtv_oauth_";

export function validRequest(p: URLSearchParams) {
  return p.get("client_id") === clientId && p.get("redirect_uri") === callback && p.get("resource") === resource &&
    p.get("response_type") === "code" && p.get("code_challenge_method") === "S256" &&
    /^[A-Za-z0-9_-]{43}$/.test(p.get("code_challenge") || "") && (p.get("scope") || "read") === "read";
}

function grantHash(code: string, challenge: string) {
  return sha256Hex(JSON.stringify([issuer, resource, clientId, callback, code, challenge]));
}

export async function authorize(workspaceId: string, p: URLSearchParams) {
  if (!validRequest(p)) throw new Error("Invalid authorization request");
  const code = randomBytes(32).toString("base64url");
  const db = await getDb();
  await db.insert(schema.aiAccessTokens).values({ id: newId("tok"), workspaceId, name: "ChatGPT", scopes: ["pending"], tokenHash: grantHash(code, p.get("code_challenge")!) });
  return code;
}

export async function exchange(p: URLSearchParams) {
  const verifier = p.get("code_verifier") || "";
  if (p.get("client_id") !== clientId || p.get("redirect_uri") !== callback || p.get("resource") !== resource ||
      p.get("grant_type") !== "authorization_code" || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return null;
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const token = oauthPrefix + randomBytes(32).toString("base64url");
  const db = await getDb();
  const t = schema.aiAccessTokens;
  // Atomically replace the short-lived code with its access token. Concurrent exchanges cannot both succeed.
  const rows = await db.update(t).set({ tokenHash: sha256Hex(token), scopes: ["read", resource], createdAt: new Date() })
    .where(and(eq(t.tokenHash, grantHash(p.get("code") || "", challenge)), isNull(t.revokedAt), gt(t.createdAt, new Date(Date.now() - 300000))))
    .returning({ id: t.id });
  return rows.length ? token : null;
}
