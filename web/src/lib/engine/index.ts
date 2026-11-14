/** Server side of the mirror engine: builds the portrait from the database and applies it to entity lists. */
import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity } from "@/lib/db/schema";
import { mirror, portrait, type Portrait, type Shown, type Signal, type Thing, type UnseenReason } from "./mirror";

export function toThing(e: Entity): Thing & { entity: Entity } {
  return { id: e.id, kind: e.kind, title: e.title, year: e.year, tags: e.tags ?? [], createdAt: new Date(e.createdAt), entity: e };
}

const SIGNAL_MAP: Record<string, Signal["kind"] | undefined> = { saved: "saved", liked: "liked", disliked: "disliked", experienced: "experienced", viewed: "seen", revisited: "seen" };

/** The person's portrait: their kept things, their statements, their accepted and rejected connections. */
export async function loadPortrait(workspaceId: string): Promise<{ portrait: Portrait; things: (Thing & { entity: Entity })[] }> {
  const db = await getDb();
  const entities = (await db.select().from(schema.entities).where(eq(schema.entities.workspaceId, workspaceId)).limit(3000)).filter((e) => !e.deletedAt && !(e.attributes as { isFactNode?: boolean }).isFactNode);
  const sig = await db.select().from(schema.tasteSignals).where(eq(schema.tasteSignals.workspaceId, workspaceId));
  const rels = await db.select({ from: schema.relations.fromEntityId, to: schema.relations.toEntityId, status: schema.relations.status, layer: schema.relations.layer }).from(schema.relations).where(eq(schema.relations.workspaceId, workspaceId));
  const signals: Signal[] = [];
  for (const s of sig) {
    if (!s.entityId) continue;
    const kind = String(s.kind).startsWith("impression:") ? "impression" : SIGNAL_MAP[String(s.kind)];
    if (kind) signals.push({ entityId: s.entityId, kind, at: new Date(s.createdAt) });
  }
  for (const r of rels) {
    if (r.layer === "world") continue;
    if (r.status === "accepted" || r.status === "rejected") for (const id of [r.from, r.to]) signals.push({ entityId: id, kind: r.status });
  }
  const things = entities.map(toThing);
  return { portrait: portrait(things, signals), things };
}

export const UNSEEN_LABEL: Record<UnseenReason, { ko: string; en: string }> = {
  dormant: { ko: "한동안 보지 않은 것", en: "not looked at for a while" },
  "thin-side": { ko: "내 세계의 얇은 면", en: "a thin side of your world" },
  bridge: { ko: "서로 닿지 않던 것을 잇는 것", en: "a bridge between parts that never met" },
};

export async function mirrorEntities(workspaceId: string, candidates: Entity[], opts: { slots: number; unseenShare?: number; bridges?: Set<string> }): Promise<Shown<Thing & { entity: Entity }>[]> {
  const { portrait: p } = await loadPortrait(workspaceId);
  return mirror(candidates.map(toThing), p, opts);
}
