import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { listEntities, listRelations, neighborhood, getCanvas, ensureDefaultCanvas, dashboardStats } from "@/lib/services/workspace";
import { aiStatus } from "@/lib/ai/providers";
import { predicateLabel } from "@/lib/ontology/predicates";
import { WorldHeader } from "@/components/world/WorldHeader";
import { VIEWS, type ViewId } from "@/components/world/views";
import { recentRecommendations } from "@/lib/services/discover";
import type { EntityCandidate } from "@/lib/providers/types";
import { GalleryPicks } from "@/components/gallery/GalleryPicks";
import { Gallery } from "@/components/gallery/Gallery";
import { CanvasEditor } from "@/components/canvas/CanvasEditor";
import { GraphView, type GraphData } from "@/components/graph/GraphView";
import { loadWorld } from "@/lib/engine";
import { trends } from "@/lib/engine/trends";
import { KIND_WORDS } from "@/lib/services/home";
import { InsightsView } from "@/components/world/InsightsView";
import { getLocale } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

/** My World — one archive, four perspectives. Every view reads the same Source / CulturalEntity / relation rows. */
export default async function WorldPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; kind?: string; canvas?: string; focus?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const view: ViewId = (VIEWS.some((v) => v.id === sp.view) ? sp.view : "gallery") as ViewId;
  const all = await listEntities(user.workspaceId, { limit: 400 });
  const count = all.length;

  let body: React.ReactNode = null;
  if (view === "gallery") {
    const entities = sp.q || sp.kind ? await listEntities(user.workspaceId, { q: sp.q, kind: sp.kind, limit: 400 }) : all;
    const showPicks = !sp.q && !sp.kind && all.length > 0;
    const picks = showPicks ? await recentRecommendations(user.workspaceId, 48) : [];
    body = (
      <div className="px-4 py-4 md:px-6">
        {showPicks && <GalleryPicks kept={all.map(item => item.title)} initial={picks.map(p => ({ id: p.id, candidate: p.candidate as unknown as EntityCandidate }))} />}
        <Suspense>
          <Gallery key={`${sp.q ?? ""}|${sp.kind ?? ""}`} initial={entities} q={sp.q} kind={sp.kind} />
        </Suspense>
      </div>
    );
  } else if (view === "board") {
    const doc = sp.canvas ? await getCanvas(user.workspaceId, sp.canvas) : null;
    const canvas = doc ?? (await getCanvas(user.workspaceId, (await ensureDefaultCanvas(user.workspaceId)).id))!;
    const archive = all.filter((a) => !canvas.entities.some((e) => e.id === a.id));
    body = (
      <div className="h-[calc(100vh-var(--topbar)-var(--worldhead))] min-h-[480px]">
        <CanvasEditor canvasId={canvas.doc.id} name={canvas.doc.name} initialCamera={canvas.doc.camera} initialObjects={canvas.objects} entities={[...canvas.entities, ...archive]} />
      </div>
    );
  } else if (view === "constellation") {
    // Focus-first: a chosen item and two hops around it; otherwise the most connected saved items and their neighbours.
    const facts = await listEntities(user.workspaceId, { limit: 400, includeFactNodes: true });
    const rels = await listRelations(user.workspaceId);
    let entities = facts;
    let relations = rels;
    if (sp.focus) ({ entities, relations } = await neighborhood(user.workspaceId, sp.focus, 2));
    else if (facts.length > 60) {
      const degree = new Map<string, number>();
      for (const r of rels) {
        degree.set(r.fromEntityId, (degree.get(r.fromEntityId) ?? 0) + 1);
        degree.set(r.toEntityId, (degree.get(r.toEntityId) ?? 0) + 1);
      }
      const hubs = all
        .slice()
        .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0))
        .slice(0, 12)
        .map((e) => e.id);
      const keep = new Set(hubs);
      for (const r of rels) if (keep.has(r.fromEntityId) || keep.has(r.toEntityId)) {
        keep.add(r.fromEntityId);
        keep.add(r.toEntityId);
      }
      entities = facts.filter((e) => keep.has(e.id)).slice(0, 160);
      const ids = new Set(entities.map((e) => e.id));
      relations = rels.filter((r) => ids.has(r.fromEntityId) && ids.has(r.toEntityId));
    }
    const ids = new Set(entities.map((e) => e.id));
    const initial: GraphData = {
      nodes: entities.map((e) => ({ id: e.id, label: e.title, kind: e.kind, year: e.year, coverUrl: e.coverUrl, isFactNode: !!(e.attributes as { isFactNode?: boolean }).isFactNode })),
      edges: relations
        .filter((r) => ids.has(r.fromEntityId) && ids.has(r.toEntityId) && r.status !== "rejected")
        .map((r) => ({ id: r.id, source: r.fromEntityId, target: r.toEntityId, predicate: r.predicate, label: predicateLabel(r.predicate), layer: r.layer, status: r.status, confidence: r.confidence, sourceKind: r.sourceKind, evidence: r.evidence })),
    };
    body = (
      <div className="h-[calc(100vh-var(--topbar)-var(--worldhead))] min-h-[480px]">
        <GraphView key={sp.focus ?? "hubs"} focusId={sp.focus} initial={initial} reduced={!sp.focus && facts.length > 60} total={facts.length} />
      </div>
    );
  } else {
    const [stats, ai, facts, world] = await Promise.all([dashboardStats(user.workspaceId), aiStatus(), listEntities(user.workspaceId, { limit: 400, includeFactNodes: true }), loadWorld(user.workspaceId)]);
    // how the keeping has been moving: the last 30 days against the half year before, by the day things were kept
    const moving = trends(world.things, new Date(), { skip: KIND_WORDS });
    const cut = (list: typeof moving.rising) => list.filter((x) => x.type === "word").slice(0, 4).map((x) => ({ label: x.label, fresh: x.fresh }));
    body = <InsightsView stats={stats} ai={ai} titles={Object.fromEntries(facts.map((e) => [e.id, e.title]))} locale={await getLocale()} moving={{ rising: cut(moving.rising), fading: cut(moving.fading) }} />;
  }

  return (
    <div className="min-h-full">
      <Suspense>
        <WorldHeader view={view} count={count} />
      </Suspense>
      <div key={view}>
        {body}
      </div>
    </div>
  );
}
