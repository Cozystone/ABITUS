/**
 * Connected-account persistence: tokens are encrypted before they touch the database and decrypted only inside
 * server code that calls a provider. `accountView` is the only shape that reaches the client.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import type { ConnectedAccount, ConnectedAccountStatus } from "@/lib/db/schema";
import { decryptSecret, encryptSecret } from "./crypto";
import { getProvider } from "./registry";
import type { OAuthTokens } from "./types";

export interface SyncSummary {
  at: string;
  jobId: string | null;
  fetched: number;
  new: number;
  duplicates: number;
  stats: Record<string, number | string>;
}

export interface AccountView {
  provider: string;
  status: ConnectedAccountStatus;
  displayName: string | null;
  scopes: string[];
  expiresAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  lastSync: SyncSummary | null;
  connectedAt: string;
}

export function accountView(row: ConnectedAccount): AccountView {
  const meta = row.meta as { lastSync?: SyncSummary };
  return {
    provider: row.provider,
    status: row.status,
    displayName: row.displayName,
    scopes: row.scopes,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    lastError: row.lastError,
    lastSync: meta.lastSync ?? null,
    connectedAt: row.createdAt.toISOString(),
  };
}

export async function listAccounts(workspaceId: string): Promise<ConnectedAccount[]> {
  const db = await getDb();
  return db.select().from(schema.connectedAccounts).where(eq(schema.connectedAccounts.workspaceId, workspaceId));
}

export async function getAccount(workspaceId: string, provider: string): Promise<ConnectedAccount | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.connectedAccounts)
    .where(and(eq(schema.connectedAccounts.workspaceId, workspaceId), eq(schema.connectedAccounts.provider, provider)))
    .limit(1);
  return row ?? null;
}

/** Store fresh tokens (new connection or re-authorisation). Keeps meta so a reconnect stays incremental. */
export async function saveConnection(workspaceId: string, provider: string, tokens: OAuthTokens): Promise<ConnectedAccount> {
  const db = await getDb();
  const values = {
    externalUserId: tokens.externalUserId ?? null,
    displayName: tokens.displayName ?? null,
    scopes: tokens.scopes ?? [],
    accessTokenEnc: encryptSecret(tokens.accessToken),
    refreshTokenEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
    expiresAt: tokens.expiresAt ? new Date(tokens.expiresAt) : null,
    status: "connected" as const,
    lastError: null,
    updatedAt: new Date(),
  };
  const existing = await getAccount(workspaceId, provider);
  if (existing) {
    const [row] = await db.update(schema.connectedAccounts).set(values).where(eq(schema.connectedAccounts.id, existing.id)).returning();
    return row;
  }
  const [row] = await db
    .insert(schema.connectedAccounts)
    .values({ id: newId("acc"), workspaceId, provider, ...values })
    .returning();
  return row;
}

function tokensOf(row: ConnectedAccount): OAuthTokens {
  if (!row.accessTokenEnc) throw new Error("No stored token");
  return {
    accessToken: decryptSecret(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc ? decryptSecret(row.refreshTokenEnc) : undefined,
    expiresAt: row.expiresAt?.getTime(),
    scopes: row.scopes,
    externalUserId: row.externalUserId ?? undefined,
    displayName: row.displayName ?? undefined,
  };
}

/** Decrypt the tokens of a connected account, refreshing them first when they expire within a minute. */
export async function getValidTokens(workspaceId: string, provider: string): Promise<{ account: ConnectedAccount; tokens: OAuthTokens }> {
  const account = await getAccount(workspaceId, provider);
  if (!account || account.status === "revoked" || !account.accessTokenEnc) throw new Error(`${provider} is not connected`);
  let tokens = tokensOf(account);
  const adapter = getProvider(provider);
  const expiring = tokens.expiresAt !== undefined && tokens.expiresAt < Date.now() + 60_000;
  if (expiring) {
    if (!adapter?.refresh || !tokens.refreshToken) {
      await setStatus(account.id, "expired", "Token expired; reconnect the account");
      throw new Error(`${provider} token expired; reconnect the account`);
    }
    try {
      tokens = await adapter.refresh(tokens);
      const db = await getDb();
      await db
        .update(schema.connectedAccounts)
        .set({
          accessTokenEnc: encryptSecret(tokens.accessToken),
          refreshTokenEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : account.refreshTokenEnc,
          expiresAt: tokens.expiresAt ? new Date(tokens.expiresAt) : null,
          status: "connected",
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.connectedAccounts.id, account.id));
    } catch (e) {
      await setStatus(account.id, "expired", `Refresh failed: ${(e as Error).message.slice(0, 200)}`);
      throw new Error(`${provider} token could not be refreshed; reconnect the account`);
    }
  }
  return { account, tokens };
}

export async function setStatus(id: string, status: ConnectedAccountStatus, lastError: string | null = null): Promise<void> {
  const db = await getDb();
  await db.update(schema.connectedAccounts).set({ status, lastError, updatedAt: new Date() }).where(eq(schema.connectedAccounts.id, id));
}

export async function patchMeta(id: string, patch: Record<string, unknown>, extra: Partial<Pick<ConnectedAccount, "lastSyncAt" | "lastError" | "status">> = {}): Promise<void> {
  const db = await getDb();
  const [row] = await db.select({ meta: schema.connectedAccounts.meta }).from(schema.connectedAccounts).where(eq(schema.connectedAccounts.id, id)).limit(1);
  await db
    .update(schema.connectedAccounts)
    .set({ meta: { ...(row?.meta ?? {}), ...patch }, ...extra, updatedAt: new Date() })
    .where(eq(schema.connectedAccounts.id, id));
}

/**
 * Revoke remotely where the provider supports it, drop the tokens and mark the row revoked. The sync cursor and the
 * snapshot of seen ids are cleared so a later reconnect starts fresh (existing entities are still recognised through
 * their external ids); the last sync summary stays for display.
 */
export async function disconnectAccount(workspaceId: string, provider: string): Promise<AccountView | null> {
  const account = await getAccount(workspaceId, provider);
  if (!account) return null;
  const adapter = getProvider(provider);
  if (adapter?.revoke && account.accessTokenEnc && account.status !== "revoked") {
    try {
      await adapter.revoke(tokensOf(account));
    } catch (e) {
      console.warn(`[connect] remote revoke failed for ${provider}:`, (e as Error).message);
    }
  }
  const db = await getDb();
  const [row] = await db
    .update(schema.connectedAccounts)
    .set({ accessTokenEnc: null, refreshTokenEnc: null, expiresAt: null, status: "revoked", lastError: null, meta: { ...account.meta, cursor: null, snapshot: [], pickerSession: null }, updatedAt: new Date() })
    .where(eq(schema.connectedAccounts.id, account.id))
    .returning();
  return accountView(row);
}
