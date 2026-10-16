/**
 * One-tap impressions (PART 16 §17): "what did you like about it?" stored as taste signals `impression:<facet>` —
 * user statements, never inferred; nothing is mandatory. Toggling off deletes the row.
 */
import "server-only";
import { and, eq, like } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import type { SignalKind } from "@/lib/db/schema";

export const FACETS = ["sound", "mood", "words", "material", "memory", "look", "unknown"] as const;
export type Facet = (typeof FACETS)[number];

export async function listImpressions(workspaceId: string, entityId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ kind: schema.tasteSignals.kind })
    .from(schema.tasteSignals)
    .where(and(eq(schema.tasteSignals.workspaceId, workspaceId), eq(schema.tasteSignals.entityId, entityId), like(schema.tasteSignals.kind, "impression:%")));
  return [...new Set(rows.map((r) => String(r.kind).slice("impression:".length)))];
}

export async function setImpression(workspaceId: string, entityId: string, facet: Facet, on: boolean): Promise<string[]> {
  const db = await getDb();
  const kind = `impression:${facet}` as SignalKind;
  await db.delete(schema.tasteSignals).where(and(eq(schema.tasteSignals.workspaceId, workspaceId), eq(schema.tasteSignals.entityId, entityId), eq(schema.tasteSignals.kind, kind)));
  if (on) await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId, entityId, kind, weight: 1 });
  return listImpressions(workspaceId, entityId);
}
