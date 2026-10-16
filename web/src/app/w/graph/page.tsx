import { GraphView, type GraphData } from "@/components/graph/GraphView";
import { requireUser } from "@/lib/auth";
import { listEntities, listRelations, neighborhood } from "@/lib/services/workspace";
import { predicateLabel } from "@/lib/ontology/predicates";

export const dynamic = "force-dynamic";

export default async function GraphPage({ searchParams }: { searchParams: Promise<{ focus?: string }> }) {
  const user = await requireUser();
  const { focus } = await searchParams;
  const { entities, relations } = focus
    ? await neighborhood(user.workspaceId, focus, 2)
    : { entities: await listEntities(user.workspaceId, { limit: 400, includeFactNodes: true }), relations: await listRelations(user.workspaceId) };
  const ids = new Set(entities.map((e) => e.id));
  const initial: GraphData = {
    nodes: entities.map((e) => ({ id: e.id, label: e.title, kind: e.kind, year: e.year, coverUrl: e.coverUrl, isFactNode: !!(e.attributes as { isFactNode?: boolean }).isFactNode })),
    edges: relations
      .filter((r) => ids.has(r.fromEntityId) && ids.has(r.toEntityId) && r.status !== "rejected")
      .map((r) => ({ id: r.id, source: r.fromEntityId, target: r.toEntityId, predicate: r.predicate, label: predicateLabel(r.predicate), layer: r.layer, status: r.status, confidence: r.confidence, sourceKind: r.sourceKind, evidence: r.evidence })),
  };
  return (
    <div className="h-full">
      <GraphView key={focus ?? "all"} focusId={focus} initial={initial} />
    </div>
  );
}
