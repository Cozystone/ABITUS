/** Server side of the mirror engine: loads one person's world from the database and applies the engine to it. */
import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity } from "@/lib/db/schema";
import { mirror, portrait, type Portrait, type Shown, type Signal, type Thing, type UnseenReason } from "./mirror";
import { buildGraph, type RGraph, type RRelation } from "./resonance";
import { isBulk, keepWeight, keptAt } from "./provenance";

export type EThing = Thing & { entity: Entity };

export function toThing(e: Entity): EThing {
  // who made it is a thread too: the channel, the artist, the author
  const a = e.attributes as { channel?: unknown; artist?: unknown; author?: unknown };
  const facets = [a.channel, a.artist, a.author].filter((x): x is string => typeof x === "string" && x.length > 1 && x.length <= 60);
  return { id: e.id, kind: e.kind, title: e.title, year: e.year, tags: e.tags ?? [], facets, createdAt: keptAt(e), weight: keepWeight(e), bulk: isBulk(e), entity: e };
}

const SIGNAL_MAP: Record<string, Signal["kind"] | undefined> = { saved: "saved", liked: "liked", disliked: "disliked", experienced: "experienced", viewed: "seen", revisited: "seen" };

export interface WorldRelation extends RRelation {
  predicate: string;
}

export interface World {
  /** the things the person kept */
  things: EThing[];
  /** fact nodes around them: people, genres, places, movements */
  facts: Entity[];
  relations: WorldRelation[];
  signals: Signal[];
  portrait: Portrait;
  /** the person's graph, built on first use */
  graph: () => RGraph;
}

/** Everything the engine may use for one person: their kept things, their statements, the facts around them. */
export async function loadWorld(workspaceId: string): Promise<World> {
  const db = await getDb();
  const all = (await db.select().from(schema.entities).where(eq(schema.entities.workspaceId, workspaceId)).limit(3000)).filter((e) => !e.deletedAt);
  const isFact = (e: Entity) => !!(e.attributes as { isFactNode?: boolean }).isFactNode;
  const things = all.filter((e) => !isFact(e)).map(toThing);
  const facts = all.filter(isFact);
  const sig = await db.select().from(schema.tasteSignals).where(eq(schema.tasteSignals.workspaceId, workspaceId));
  const relations = (await db
    .select({ from: schema.relations.fromEntityId, to: schema.relations.toEntityId, status: schema.relations.status, layer: schema.relations.layer, predicate: schema.relations.predicate })
    .from(schema.relations)
    .where(eq(schema.relations.workspaceId, workspaceId))) as WorldRelation[];
  const signals: Signal[] = [];
  for (const s of sig) {
    if (!s.entityId) continue;
    const kind = String(s.kind).startsWith("impression:") ? "impression" : SIGNAL_MAP[String(s.kind)];
    if (kind) signals.push({ entityId: s.entityId, kind, at: new Date(s.createdAt) });
  }
  for (const r of relations) {
    if (r.layer === "world") continue;
    if (r.status === "accepted" || r.status === "rejected") for (const id of [r.from, r.to]) signals.push({ entityId: id, kind: r.status });
  }
  let g: RGraph | null = null;
  const graph = () => (g ??= buildGraph([...things.map((t) => ({ id: t.id, tags: [...(t.tags ?? []), ...(t.facets ?? [])] })), ...facts.map((f) => ({ id: f.id, isFact: true, tags: f.tags ?? [] }))], relations));
  return { things, facts, relations, signals, portrait: portrait(things, signals), graph };
}

/** The person's portrait: their kept things, their statements, their accepted and rejected connections. */
export async function loadPortrait(workspaceId: string): Promise<{ portrait: Portrait; things: EThing[] }> {
  const w = await loadWorld(workspaceId);
  return { portrait: w.portrait, things: w.things };
}

export const UNSEEN_LABEL: Record<UnseenReason, { ko: string; en: string }> = {
  dormant: { ko: "한동안 보지 않은 것", en: "not looked at for a while" },
  "thin-side": { ko: "내 세계의 얇은 면", en: "a thin side of your world" },
  bridge: { ko: "서로 닿지 않던 것을 잇는 것", en: "a bridge between parts that never met" },
};

export async function mirrorEntities(workspaceId: string, candidates: Entity[], opts: { slots: number; unseenShare?: number; bridges?: Set<string> }): Promise<Shown<EThing>[]> {
  const { portrait: p } = await loadPortrait(workspaceId);
  return mirror(candidates.map(toThing), p, opts);
}
