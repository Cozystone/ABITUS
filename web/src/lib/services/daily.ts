/**
 * Today: a finite set of up to four things from the person's own archive, composed by the engine
 * (lib/engine/today.ts): what their recent keeping and saying brings to mind, arranged by the mirror, with at most
 * one side they have not looked at. Stable for the day. No reasons are shown.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { loadWorld, type World } from "@/lib/engine";
import { composeToday, dayKey } from "@/lib/engine/today";
import type { Entity } from "@/lib/db/schema";

export { dayKey };

const TRYABLE = new Set(["place", "food", "music", "film", "album"]);

export interface DailyItem {
  /** position in today's set; the key feedback refers to */
  slot: string;
  role: "mirror" | "unseen";
  entity: Pick<Entity, "id" | "kind" | "title" | "subtitle" | "year" | "coverUrl" | "attributes" | "tags" | "createdAt" | "description">;
  /** the kept thing that brought this one to mind */
  other?: Pick<Entity, "id" | "title" | "coverUrl" | "kind"> | null;
  title: string;
  /** something to go to, eat, watch or hear that the person has not marked as lived */
  tryable: boolean;
  href: string;
}

export async function buildDaily(workspaceId: string, now = new Date(), loaded?: World): Promise<{ date: string; items: DailyItem[] }> {
  const world = loaded ?? (await loadWorld(workspaceId));
  const picks = composeToday({ things: world.things, graph: world.graph(), portrait: world.portrait, signals: world.signals, now, salt: workspaceId });
  const lived = new Set(world.signals.filter((s) => s.kind === "experienced").map((s) => s.entityId));
  const byId = new Map(world.things.map((t) => [t.id, t.entity]));
  const items = picks.map((p, i): DailyItem => {
    const e = p.thing.entity;
    const from = p.from ? byId.get(p.from) : null;
    return {
      slot: String(i + 1),
      role: p.role,
      entity: e,
      other: from ? { id: from.id, title: from.title, coverUrl: from.coverUrl, kind: from.kind } : null,
      title: e.title,
      tryable: TRYABLE.has(e.kind) && !lived.has(e.id),
      href: `/w/entity/${e.id}`,
    };
  });
  return { date: dayKey(now), items };
}

/** Feedback on today's set → taste signals (seen / like / skip / tried). A statement by the person, never an inference. */
export async function recordDailyFeedback(workspaceId: string, input: { entityId?: string | null; action: "seen" | "like" | "skip" | "tried"; recommendationId?: string | null }): Promise<void> {
  const db = await getDb();
  const kind = input.action === "like" ? "liked" : input.action === "skip" ? "disliked" : input.action === "tried" ? "experienced" : "viewed";
  if (input.entityId) await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId, entityId: input.entityId, kind, weight: input.action === "skip" ? 0.5 : 1 });
  if (input.recommendationId && (input.action === "tried" || input.action === "skip"))
    await db
      .update(schema.recommendations)
      .set({ status: input.action === "tried" ? "tried" : "dismissed" })
      .where(and(eq(schema.recommendations.id, input.recommendationId), eq(schema.recommendations.workspaceId, workspaceId)));
}
