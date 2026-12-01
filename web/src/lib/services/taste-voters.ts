/**
 * What speaks for one person when candidates from outside are ranked: everything they kept, imports included, each as
 * loudly as keeping it says (lib/engine/provenance), plus what they said. Nothing about anyone else.
 */
import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { loadWorld, type World } from "@/lib/engine";
import type { Ranked, Voter } from "@/lib/engine/taste-rank";
import { paletteCategory } from "@/lib/palette";
import type { EntityCandidate } from "@/lib/providers/types";

/** Ranking cost grows with voters; beyond this the quietest and oldest add nothing measurable. */
const MAX_VOTERS = 800;
const STATEMENTS = new Set(["liked", "experienced", "impression", "accepted"]);

export interface Taste {
  voters: Voter[];
  declined: Ranked[];
  /** the media of what the person kept, for mixing a wall in their proportions */
  kept: string[];
}

export async function tasteOf(workspaceId: string, loaded?: World): Promise<Taste> {
  const db = await getDb();
  const { collections: b, collectionItems: m, recommendations: r } = schema;
  const [world, members, refused] = await Promise.all([
    loaded ?? loadWorld(workspaceId),
    db.select({ board: m.collectionId, id: m.entityId }).from(m).innerJoin(b, eq(m.collectionId, b.id)).where(eq(b.workspaceId, workspaceId)).limit(4000),
    db.select({ candidate: r.candidate }).from(r).where(and(eq(r.workspaceId, workspaceId), inArray(r.status, ["dismissed"]))).orderBy(desc(r.createdAt)).limit(200),
  ]);
  const boards = new Map<string, string[]>();
  for (const x of members) (boards.get(x.id) ?? boards.set(x.id, []).get(x.id)!).push(x.board);
  const said = new Set(world.signals.filter((s) => STATEMENTS.has(s.kind)).map((s) => s.entityId));
  const usable = world.things.filter((t) => t.entity.privacy !== "excluded_from_ai");
  const asRanked = (c: EntityCandidate): Ranked => ({ title: c.title, kind: c.kind, tags: c.tags ?? [], attributes: c.attributes ?? {} });
  const voters: Voter[] = usable
    .filter((t) => !world.portrait.declined.has(t.id))
    .map((t) => ({ id: t.id, title: t.title, kind: t.kind, tags: t.tags ?? [], attributes: t.entity.attributes, weight: Math.min(1, (t.weight ?? 1) + (said.has(t.id) ? 0.3 : 0)), keptAt: t.createdAt, boards: boards.get(t.id) ?? [] }))
    .sort((x, y) => y.weight - x.weight || +y.keptAt! - +x.keptAt!)
    .slice(0, MAX_VOTERS);
  const declined = [
    ...usable.filter((t) => world.portrait.declined.has(t.id)).map((t) => ({ title: t.title, kind: t.kind, tags: t.tags ?? [], attributes: t.entity.attributes })),
    ...refused.map((x) => asRanked(x.candidate as unknown as EntityCandidate)),
  ];
  const kept = usable.map((t) => paletteCategory({ kind: t.entity.kind, title: t.title, attributes: t.entity.attributes, externalIds: t.entity.externalIds, provider: "", confidence: 1 } as EntityCandidate));
  return { voters, declined, kept };
}
