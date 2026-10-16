import { withUser } from "@/lib/api";
import { listEntities, listRelations, neighborhood } from "@/lib/services/workspace";
import { predicateLabel } from "@/lib/ontology/predicates";

/** Graph projection for the Connection View (renderer-agnostic nodes/edges). */
export async function GET(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    const entityId = url.searchParams.get("entityId");
    const depth = Number(url.searchParams.get("depth") ?? 2);
    const { entities, relations } = entityId
      ? await neighborhood(user.workspaceId, entityId, depth)
      : { entities: await listEntities(user.workspaceId, { limit: 400, includeFactNodes: true }), relations: await listRelations(user.workspaceId) };
    const ids = new Set(entities.map((e) => e.id));
    const nodes = entities.map((e) => ({
      id: e.id,
      label: e.title,
      kind: e.kind,
      year: e.year,
      coverUrl: e.coverUrl,
      isFactNode: !!(e.attributes as { isFactNode?: boolean }).isFactNode,
    }));
    const edges = relations
      .filter((r) => ids.has(r.fromEntityId) && ids.has(r.toEntityId) && r.status !== "rejected")
      .map((r) => ({ id: r.id, source: r.fromEntityId, target: r.toEntityId, predicate: r.predicate, label: predicateLabel(r.predicate), layer: r.layer, status: r.status, confidence: r.confidence, sourceKind: r.sourceKind, evidence: r.evidence }));
    return { nodes, edges };
  });
}
