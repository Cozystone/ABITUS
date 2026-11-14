"use client";
import { humanizeEvidence, predicateLabel } from "@/lib/ontology/predicates";

/**
 * Constellation — "Why things connect." Cytoscape.js projection of entity_relation. Data stays in ABITUS; Cytoscape only
 * renders. Three relation layers are drawn differently (world solid · personal dashed · interpretation dotted) and
 * proposals are faded until accepted. Large archives open focus-first (hubs + neighbours) and expand on demand.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import { api, KIND_COLORS } from "@/lib/client";
import { useShell, useT } from "@/components/shell/ShellContext";

interface GNode {
  id: string;
  label: string;
  kind: string;
  year: number | null;
  coverUrl: string | null;
  isFactNode: boolean;
}
interface GEdge {
  id: string;
  source: string;
  target: string;
  predicate: string;
  label: string;
  layer: "world" | "personal" | "interpretation";
  status: "proposed" | "accepted" | "rejected";
  confidence: number;
  sourceKind: string;
  evidence: Record<string, unknown>;
}
export type GraphData = { nodes: GNode[]; edges: GEdge[] };

const LAYER_META = {
  world: { label: "Verified facts", hint: "from catalogues or declared by you", color: "#777775" },
  personal: { label: "Your links", hint: "placed together, grouped, connected", color: "#2457d6" },
  interpretation: { label: "Interpretations", hint: "rules, embeddings or a model — faded until you accept", color: "#e54835" },
} as const;

export function GraphView({ focusId, initial, reduced = false, total }: { focusId?: string; initial: GraphData; reduced?: boolean; total?: number }) {
  const router = useRouter();
  const { openPanel } = useShell();
  const ref = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [data, setData] = useState<GraphData>(initial);
  const [selectedEdge, setSelectedEdge] = useState<GEdge | null>(null);
  const [selectedNode, setSelectedNode] = useState<GNode | null>(null);
  const [layers, setLayers] = useState<Record<GEdge["layer"], boolean>>({ world: true, personal: true, interpretation: true });
  const [showFacts, setShowFacts] = useState(initial.nodes.length <= 40);
  const [busy, setBusy] = useState(false);
  const { t, locale } = useT();
  const layerLabel = (l: "world" | "personal" | "interpretation") => t(`graph.${l}` as const);
  const layerHint = (l: "world" | "personal" | "interpretation") => t(`graph.${l}.hint` as const);
  const [note, setNote] = useState<string | null>(null);
  const [layingOut, setLayingOut] = useState(true);

  async function load() {
    const d = await api<GraphData>(`/api/graph${focusId ? `?entityId=${focusId}&depth=2` : ""}`);
    setData(d);
  }

  const elements = useMemo<ElementDefinition[]>(() => {
    const visibleNodes = data.nodes.filter((n) => showFacts || !n.isFactNode);
    const ids = new Set(visibleNodes.map((n) => n.id));
    const edges = data.edges.filter((e) => layers[e.layer] && ids.has(e.source) && ids.has(e.target));
    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
      degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
    }
    return [
      ...visibleNodes.map((n) => ({ data: { ...n, cover: n.coverUrl && !n.isFactNode ? n.coverUrl : undefined, degree: degree.get(n.id) ?? 0, color: KIND_COLORS[n.kind] ?? "#888", focus: n.id === focusId ? 1 : 0 } })),
      ...edges.map((e) => ({ data: { ...e, evidence: JSON.stringify(e.evidence) } })),
    ];
  }, [data, layers, showFacts, focusId]);

  useEffect(() => {
    if (!ref.current) return;
    setLayingOut(true);
    const n = elements.filter((e) => !("source" in e.data)).length;
    const cy = cytoscape({
      container: ref.current,
      elements,
      style: [
        { selector: "node", style: { "background-color": "data(color)", label: "data(label)", "font-size": 10, "font-family": "Inter, Pretendard Variable, sans-serif", color: "#4a4a48", "text-valign": "bottom", "text-margin-y": 5, width: "mapData(degree, 0, 12, 16, 48)", height: "mapData(degree, 0, 12, 16, 48)", "text-max-width": "120px", "text-wrap": "ellipsis", "border-width": 1, "border-color": "#171717" } },
        // image nodes: the cover becomes the node (a map of things, not a developer graph)
        { selector: "node[cover]", style: { "background-image": "data(cover)", "background-fit": "cover", "background-color": "#e4e4df", width: "mapData(degree, 0, 12, 30, 64)", height: "mapData(degree, 0, 12, 30, 64)", "border-width": 2, "border-color": "#f7f7f5", shape: "ellipse" } },
        { selector: "node[?isFactNode]", style: { shape: "round-rectangle", "background-opacity": 0.35, "border-style": "dashed", "font-style": "italic", "font-size": 9 } },
        { selector: "node[focus = 1]", style: { "border-width": 3, "border-color": "#b5452b", "font-weight": "bold" } },
        { selector: "node:selected", style: { "border-width": 3, "border-color": "#2f4f8f" } },
        { selector: "edge", style: { width: "mapData(confidence, 0, 1, 0.7, 2.6)", "line-color": "#9a9a96", "curve-style": n > 150 ? "haystack" : "bezier", label: n > 40 ? "" : "data(label)", "font-size": 7, "text-rotation": "autorotate", color: "#8b877b", "text-background-color": "#f7f7f5", "text-background-opacity": 0.85, "text-background-padding": "1px" } },
        { selector: "edge[layer = 'personal']", style: { "line-style": "dashed", "line-color": "#2f4f8f", color: "#2f4f8f" } },
        { selector: "edge[layer = 'interpretation']", style: { "line-style": "dotted", "line-color": "#b5452b", color: "#b5452b" } },
        { selector: "edge[status = 'proposed']", style: { opacity: 0.4 } },
        { selector: "edge:selected", style: { width: 3.5, "line-color": "#171717" } },
        { selector: ".faded", style: { opacity: 0.12 } },
      ],
      layout: n > 200 ? ({ name: "concentric", animate: false, concentric: (node: { degree: () => number }) => node.degree(), levelWidth: () => 2, padding: 30 } as cytoscape.LayoutOptions) : ({ name: "cose", animate: false, nodeRepulsion: () => 9000, idealEdgeLength: () => 90, numIter: n > 120 ? 400 : 1000, padding: 30 } as cytoscape.LayoutOptions),
    });
    cyRef.current = cy;
    setLayingOut(false);
    cy.on("tap", "edge", (ev) => {
      const d = ev.target.data();
      setSelectedEdge({ ...d, evidence: JSON.parse(d.evidence) });
      setSelectedNode(null);
    });
    cy.on("tap", "node", (ev) => {
      const node = ev.target;
      setSelectedNode(node.data());
      setSelectedEdge(null);
      cy.elements().addClass("faded");
      node.closedNeighborhood().removeClass("faded");
    });
    cy.on("tap", (ev) => {
      if (ev.target === cy) {
        cy.elements().removeClass("faded");
        setSelectedNode(null);
        setSelectedEdge(null);
      }
    });
    cy.on("dbltap", "node", (ev) => {
      const d = ev.target.data() as GNode;
      if (d.isFactNode) router.push(`/w/world?view=constellation&focus=${d.id}`);
      else openPanel(d.id);
    });
    return () => {
      cy.destroy();
    };
  }, [elements, router, openPanel]);

  async function respond(status: "accepted" | "rejected") {
    if (!selectedEdge) return;
    setBusy(true);
    try {
      await api(`/api/relations/${selectedEdge.id}`, { method: "PATCH", json: { status } });
      await load();
      setSelectedEdge(null);
    } finally {
      setBusy(false);
    }
  }
  async function propose() {
    setBusy(true);
    try {
      const r = await api<{ proposed: number }>("/api/relations?action=propose", { method: "POST" });
      setNote(`${r.proposed} new candidate${r.proposed === 1 ? "" : "s"} from facts, attributes, placement and embeddings.`);
      await load();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function clearProposed() {
    setBusy(true);
    try {
      const r = await api<{ deleted: number }>("/api/relations?scope=proposed", { method: "DELETE" });
      setNote(`${r.deleted} unreviewed candidate${r.deleted === 1 ? "" : "s"} cleared.`);
      await load();
    } finally {
      setBusy(false);
    }
  }

  const counts = { nodes: data.nodes.length, edges: data.edges.length, proposed: data.edges.filter((e) => e.status === "proposed").length };

  return (
    <div className="flex h-full" data-testid="graph-view">
      <div className="relative min-w-0 flex-1">
        <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-2 text-[12px]">
          <button className="btn btn-primary" onClick={propose} disabled={busy} data-testid="graph-propose">
            {busy ? "…" : t("graph.propose")}
          </button>
          {(["world", "personal", "interpretation"] as const).map((l) => (
            <label key={l} className="flex items-center gap-1.5 rounded bg-bg/90 px-2 py-1" title={layerHint(l)}>
              <input type="checkbox" checked={layers[l]} onChange={(e) => setLayers({ ...layers, [l]: e.target.checked })} />
              <span className="inline-block h-0 w-5 border-t-2" style={{ borderColor: LAYER_META[l].color, borderStyle: l === "world" ? "solid" : l === "personal" ? "dashed" : "dotted" }} aria-hidden />
              {layerLabel(l)}
            </label>
          ))}
          <label className="flex items-center gap-1 rounded bg-bg/90 px-2 py-1">
            <input type="checkbox" checked={showFacts} onChange={(e) => setShowFacts(e.target.checked)} /> {t("graph.facts")}
          </label>
          <button className="btn btn-ghost bg-bg/90" onClick={() => cyRef.current?.fit(undefined, 30)}>
            {t("graph.fit")}
          </button>
          <button className="btn btn-ghost bg-bg/90" onClick={clearProposed} disabled={busy || !counts.proposed} data-testid="graph-clear-proposed">
            {t("graph.clear")}
          </button>
          <span className="label rounded bg-bg/90 px-2 py-1" data-testid="graph-counts">
            {t("graph.counts", { nodes: counts.nodes, edges: counts.edges, proposed: counts.proposed })}
          </span>
        </div>
        {(reduced || focusId) && (
          <p className="absolute left-3 top-14 z-10 rounded bg-bg/90 px-2 py-1 text-[12px] text-ink-2" data-testid="graph-scope">
            {focusId ? (
              <>
                {locale === "ko" ? "한 항목에서 두 걸음까지. " : "Two hops around one item. "}
                <Link href="/w/world?view=constellation" className="underline">
                  {locale === "ko" ? "전체로 돌아가기" : "Back to hubs"}
                </Link>
              </>
            ) : locale === "ko" ? (
              <>가장 많이 이어진 항목과 그 이웃만 보여줘요 (전체 {total}개 중 {counts.nodes}개). 사실 노드를 두 번 누르면 그 주변이 펼쳐져요.</>
            ) : (
              <>
                Showing the most connected items and their neighbours ({counts.nodes} of {total}). Double-click a fact node to expand around it.
              </>
            )}
          </p>
        )}
        {note && (
          <p className="absolute bottom-3 left-3 z-10 max-w-lg rounded bg-bg/90 px-2 py-1 text-[12px] text-ink-2" role="status">
            {note}
          </p>
        )}
        {layingOut && <div className="skeleton absolute inset-4" aria-hidden />}
        <div ref={ref} className="h-full w-full" data-testid="graph-canvas" />
        {data.nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="t-title max-w-md text-center text-ink-3">{locale === "ko" ? "아직 별자리가 없어요. 몇 가지를 담고 다시 오면 서로 어떻게 이어지는지 보여요." : "No constellation yet. Capture a few things, then come back to see how they relate."}</p>
          </div>
        )}
      </div>
      <aside className="hidden w-80 flex-none overflow-auto border-l border-line bg-bg p-5 text-[14px] scrollbar-thin md:block" data-testid="graph-side">
        {selectedEdge ? (
          <div className="fade-up">
            <div className="label">
              {LAYER_META[selectedEdge.layer].label} · {selectedEdge.sourceKind} · {selectedEdge.status}
            </div>
            <h3 className="t-h mt-1">{predicateLabel(selectedEdge.predicate, locale)}</h3>
            <p className="t-small mt-1 text-ink-2">
              {data.nodes.find((n) => n.id === selectedEdge.source)?.label} → {data.nodes.find((n) => n.id === selectedEdge.target)?.label}
            </p>
            <p className="t-small mt-2">
              Confidence <span className="font-mono">{Math.round(selectedEdge.confidence * 100)}%</span>
              {selectedEdge.sourceKind === "ai" || selectedEdge.sourceKind === "rules" ? " · inferred, not a fact" : selectedEdge.sourceKind === "provider" ? " · from a catalogue" : " · declared by you"}
            </p>
            <div className="mt-3">
              <div className="label">{t("graph.why")}</div>
              <p className="t-body mt-1">{humanizeEvidence((selectedEdge.evidence as { detail?: string } | null)?.detail, locale) || predicateLabel(selectedEdge.predicate, locale)}</p>
            </div>
            {selectedEdge.status === "proposed" && (
              <div className="mt-3 flex gap-2">
                <button className="btn btn-primary" onClick={() => respond("accepted")} disabled={busy} data-testid="graph-accept">
                  {t("graph.accept")}
                </button>
                <button className="btn" onClick={() => respond("rejected")} disabled={busy}>
                  {t("graph.reject")}
                </button>
              </div>
            )}
            {selectedEdge.status === "accepted" && selectedEdge.sourceKind !== "provider" && (
              <button className="btn btn-ghost mt-3" onClick={() => respond("rejected")} disabled={busy}>
                Reject this relation
              </button>
            )}
          </div>
        ) : selectedNode ? (
          <div className="fade-up">
            <div className="kind" style={{ color: KIND_COLORS[selectedNode.kind] }}>
              {selectedNode.kind}
              {selectedNode.year ? ` · ${selectedNode.year}` : ""}
              {selectedNode.isFactNode ? " · fact node" : ""}
            </div>
            <h3 className="t-h mt-1">{selectedNode.label}</h3>
            {selectedNode.coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={selectedNode.coverUrl} alt="" className="mt-2 w-full rounded object-cover" referrerPolicy="no-referrer" />
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {!selectedNode.isFactNode && (
                <button className="btn" onClick={() => openPanel(selectedNode.id)}>
                  Details
                </button>
              )}
              <Link className="btn btn-ghost" href={`/w/world?view=constellation&focus=${selectedNode.id}`}>
                Expand around this
              </Link>
            </div>
          </div>
        ) : (
          <div className="t-small leading-5 text-ink-2">
            <p className="t-h text-ink">{t("graph.threeKinds")}</p>
            {(["world", "personal", "interpretation"] as const).map((l) => (
              <p key={l} className="mt-2">
                <span className="mr-2 inline-block h-0 w-6 border-t-2 align-middle" style={{ borderColor: LAYER_META[l].color, borderStyle: l === "world" ? "solid" : l === "personal" ? "dashed" : "dotted" }} aria-hidden />
                <b className="text-ink">{layerLabel(l)}</b>: {layerHint(l)}.
              </p>
            ))}
            <p className="mt-3">{t("graph.help")}</p>
          </div>
        )}
      </aside>
    </div>
  );
}
