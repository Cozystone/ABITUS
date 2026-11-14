/** ABITUS ID: handle, visibility and the items a person chose to show. Private by default. */
import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity } from "@/lib/db/schema";

export const HANDLE_RE = /^[a-z0-9][a-z0-9_.]{2,23}$/;
const RESERVED = new Set(["admin", "api", "login", "register", "abitus", "motive", "settings", "www", "help", "about", "u", "w", "m"]);

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@/, "").toLowerCase();
}
export function handleProblem(h: string): string | null {
  if (!HANDLE_RE.test(h)) return "format";
  if (RESERVED.has(h)) return "reserved";
  return null;
}

export async function getProfile(workspaceId: string) {
  const db = await getDb();
  const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.workspaceId, workspaceId)).limit(1);
  const items = await db.select({ entityId: schema.profileItems.entityId }).from(schema.profileItems).where(eq(schema.profileItems.workspaceId, workspaceId));
  return { profile: p ?? null, itemIds: items.map((i) => i.entityId) };
}

export async function saveProfile(workspaceId: string, input: { handle: string; bio?: string | null; isPublic: boolean }): Promise<{ ok: true } | { ok: false; problem: string }> {
  const handle = normalizeHandle(input.handle);
  const problem = handleProblem(handle);
  if (problem) return { ok: false, problem };
  const db = await getDb();
  const [taken] = await db.select().from(schema.profiles).where(eq(schema.profiles.handle, handle)).limit(1);
  if (taken && taken.workspaceId !== workspaceId) return { ok: false, problem: "taken" };
  await db
    .insert(schema.profiles)
    .values({ workspaceId, handle, bio: input.bio?.slice(0, 160) ?? null, isPublic: input.isPublic })
    .onConflictDoUpdate({ target: schema.profiles.workspaceId, set: { handle, bio: input.bio?.slice(0, 160) ?? null, isPublic: input.isPublic, updatedAt: new Date() } });
  return { ok: true };
}

export async function setProfileItem(workspaceId: string, entityId: string, on: boolean): Promise<void> {
  const db = await getDb();
  if (on) await db.insert(schema.profileItems).values({ workspaceId, entityId }).onConflictDoNothing();
  else await db.delete(schema.profileItems).where(and(eq(schema.profileItems.workspaceId, workspaceId), eq(schema.profileItems.entityId, entityId)));
}

/** What the world may see: only a public profile, only chosen items, only presentation fields. */
export async function publicProfile(rawHandle: string): Promise<{ handle: string; name: string; bio: string | null; items: Entity[] } | null> {
  const db = await getDb();
  const handle = normalizeHandle(rawHandle);
  const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.handle, handle)).limit(1);
  if (!p || !p.isPublic) return null;
  const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, p.workspaceId)).limit(1);
  const [owner] = ws ? await db.select({ name: schema.users.displayName }).from(schema.users).where(eq(schema.users.id, ws.ownerId)).limit(1) : [];
  const ids = (await db.select({ id: schema.profileItems.entityId }).from(schema.profileItems).where(eq(schema.profileItems.workspaceId, p.workspaceId))).map((r) => r.id);
  const items = ids.length ? await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, p.workspaceId), inArray(schema.entities.id, ids))).orderBy(desc(schema.entities.createdAt)) : [];
  return { handle, name: owner?.name ?? handle, bio: p.bio, items: items.filter((e) => !e.deletedAt) };
}
