import "server-only";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { eq, and, gt } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";

const COOKIE = "motive_session";
const SESSION_DAYS = 30;

export async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash);
}

export async function createSession(userId: string): Promise<string> {
  const db = await getDb();
  const id = newId("ses");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(schema.sessions).values({ id, userId, expiresAt });
  const jar = await cookies();
  jar.set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return id;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const sid = jar.get(COOKIE)?.value;
  if (sid) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sid));
  }
  jar.delete(COOKIE);
}

export interface CurrentUser {
  id: string;
  email: string;
  displayName: string;
  workspaceId: string;
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const jar = await cookies();
  const sid = jar.get(COOKIE)?.value;
  if (!sid) return null;
  const db = await getDb();
  const rows = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      displayName: schema.users.displayName,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, sid), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  const u = rows[0];
  if (!u) return null;
  const ws = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, u.id))
    .limit(1);
  let workspaceId = ws[0]?.id;
  if (!workspaceId) {
    workspaceId = newId("ws");
    await db.insert(schema.workspaces).values({ id: workspaceId, ownerId: u.id, name: `${u.displayName}'s workspace` });
  }
  return { ...u, workspaceId };
}

export async function registerUser(email: string, password: string, displayName: string): Promise<CurrentUser> {
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  const existing = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, normalized)).limit(1);
  if (existing[0]) throw new Error("An account with this email already exists.");
  const id = newId("usr");
  await db.insert(schema.users).values({ id, email: normalized, passwordHash: await hashPassword(password), displayName });
  const workspaceId = newId("ws");
  await db.insert(schema.workspaces).values({ id: workspaceId, ownerId: id, name: `${displayName}'s workspace` });
  await createSession(id);
  return { id, email: normalized, displayName, workspaceId };
}

export async function loginUser(email: string, password: string): Promise<CurrentUser> {
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  const rows = await db.select().from(schema.users).where(eq(schema.users.email, normalized)).limit(1);
  const u = rows[0];
  if (!u || !(await verifyPassword(password, u.passwordHash))) throw new Error("Invalid email or password.");
  await createSession(u.id);
  const user = await getCurrentUser();
  if (!user) throw new Error("Session could not be established.");
  return user;
}

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) throw new Error("UNAUTHENTICATED");
  return u;
}
