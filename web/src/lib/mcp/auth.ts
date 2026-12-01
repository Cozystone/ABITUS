/**
 * AI access tokens for the gateway: "mtv_" + 32 random bytes (base64url). Only the sha256 hash is stored; the raw
 * token is shown once at creation. Every tool call is appended to ai_access_log.
 */
import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { oauthLifetime, oauthPrefix, resource } from "./oauth";
import { newId } from "@/lib/ids";
import { sha256Hex } from "@/lib/connect/crypto";
import type { AiAccessToken } from "@/lib/db/schema";

export const TOKEN_PREFIX = "mtv_";

export interface TokenView {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export function tokenView(t: AiAccessToken): TokenView {
  return { id: t.id, name: t.name, scopes: t.scopes, createdAt: t.createdAt.toISOString(), lastUsedAt: t.lastUsedAt?.toISOString() ?? null, revokedAt: t.revokedAt?.toISOString() ?? null };
}

export async function createAiToken(workspaceId: string, name: string, scopes: string[] = ["read"]): Promise<{ token: string; record: TokenView }> {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const db = await getDb();
  const [row] = await db
    .insert(schema.aiAccessTokens)
    .values({ id: newId("tok"), workspaceId, name: name.trim().slice(0, 80) || "Claude", tokenHash: sha256Hex(token), scopes })
    .returning();
  return { token, record: tokenView(row) };
}

export async function listAiTokens(workspaceId: string): Promise<TokenView[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.aiAccessTokens).where(eq(schema.aiAccessTokens.workspaceId, workspaceId)).orderBy(desc(schema.aiAccessTokens.createdAt)).limit(50);
  return rows.filter(row => !row.scopes.includes("pending") &&
    !(row.scopes.includes(resource) && Date.now() - row.createdAt.getTime() >= oauthLifetime * 1000)).map(tokenView);
}

export async function revokeAiToken(workspaceId: string, id: string): Promise<boolean> {
  const db = await getDb();
  const res = await db
    .update(schema.aiAccessTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.aiAccessTokens.id, id), eq(schema.aiAccessTokens.workspaceId, workspaceId), isNull(schema.aiAccessTokens.revokedAt)))
    .returning({ id: schema.aiAccessTokens.id });
  return res.length > 0;
}

export interface AuthContext {
  tokenId: string;
  workspaceId: string;
  scopes: string[];
}

/** Resolve a Bearer token from the request headers; null when missing, unknown or revoked. */
export async function authenticateBearer(headers: Headers): Promise<AuthContext | null> {
  const h = headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  if (!m || !m[1].startsWith(TOKEN_PREFIX)) return null;
  const db = await getDb();
  const [row] = await db.select().from(schema.aiAccessTokens).where(and(eq(schema.aiAccessTokens.tokenHash, sha256Hex(m[1])), isNull(schema.aiAccessTokens.revokedAt))).limit(1);
  if (!row) return null;
  if (m[1].startsWith(oauthPrefix) && (Date.now() - row.createdAt.getTime() >= oauthLifetime * 1000 ||
      !row.scopes.includes(resource) || !row.scopes.includes("read"))) return null;
  await db.update(schema.aiAccessTokens).set({ lastUsedAt: new Date() }).where(eq(schema.aiAccessTokens.id, row.id));
  return { tokenId: row.id, workspaceId: row.workspaceId, scopes: row.scopes.length ? row.scopes : ["read"] };
}

export async function appendAccessLog(workspaceId: string, tokenId: string | null, entry: { tool: string; argsSummary: string; resultCount: number }): Promise<void> {
  const db = await getDb();
  await db.insert(schema.aiAccessLogs).values({ id: newId("log"), workspaceId, tokenId, tool: entry.tool, argsSummary: entry.argsSummary, resultCount: entry.resultCount });
}

export async function listAccessLogs(workspaceId: string, limit = 50) {
  const db = await getDb();
  const rows = await db.select().from(schema.aiAccessLogs).where(eq(schema.aiAccessLogs.workspaceId, workspaceId)).orderBy(desc(schema.aiAccessLogs.createdAt)).limit(limit);
  return rows.map((r) => ({ id: r.id, tokenId: r.tokenId, tool: r.tool, argsSummary: r.argsSummary, resultCount: r.resultCount, createdAt: r.createdAt.toISOString() }));
}
