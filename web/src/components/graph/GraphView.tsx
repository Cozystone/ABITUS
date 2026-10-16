"use client";

/**
 * Connection View — Cytoscape.js projection of entity_relation. Data stays in MOTIVE; Cytoscape only renders.
 * Edge styling encodes the three layers (world solid, personal dashed, interpretation dotted) and proposal status.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import { api, KIND_COLORS } from "@/lib/client";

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

export function GraphView({ focusId, initial }: { focusId?: string; initial: GraphData }) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [data, setData] = useState<GraphData>(initial);
  const [selectedEdge, setSelectedEdge] = useState<GEdge | null>(null);
  const [selectedNode, setSelectedNode] = useState<GNode | null>(null);
  const [layers, setLayers] = useState<Record<GEdge["layer"], boolean>>({ world: true, personal: true, interpretation: true });
  const [showFacts, setShowFacts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function load() {
    const d = await api<GraphData>(`/api/graph${focusId ? `?entityId=${focusId}&depth=2` : ""}`);
    setData(d);
  }

  const elements = useMemo<ElementDefinition[]>(() => {
    if (!data) return [];
    const visibleNodes = data.nodes.filter((n) => showFacts || !n.isFactNode);
    const ids = new Set(visibleNodes.map((n) => n.id));
    const edges = data.edges.filter((e) => layers[e.layer] && ids.has(e.source) && ids.has(e.target));
    const degree = new Map<string, number>();
    for (const e of edges) {
      degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
      degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
    }
    return [
      ...visibleNodes.map((n) => ({ data: { ...n, degree: degree.get(n.id) ?? 0, color: KIND_COLORS[n.kind] ?? "#888" } })),
      ...edges.map((e) => ({ data: { ...e, evidence: JSON.stringify(e.evidence) } })),
    ];
  }, [data, layers, showFacts]);

  useEffect(() => {
    if (!ref.current) return;
    const cy = cytoscape({
      container: ref.current,
      elements,
      style: [
        { selector: "node", style: { "background-color": "data(color)", label: "data(label)", "font-size": 9, "font-family": "ui-monospace, monospace", color: "#4a4739", "text-valign": "bottom", "text-margin-y": 4, width: "mapData(degree, 0, 12, 14, 44)", height: "mapData(degree, 0, 12, 14, 44)", "text-max-width": "110px", "text-wrap": "ellipsis", "border-width": 1, "border-color": "#16150f" } },
        { selector: "node[?isFactNode]", style: { shape: "round-rectangle", "background-opacity": 0.35, "border-style": "dashed", "font-style": "italic" } },
        { selector: "node:selected", style: { "border-width": 3, "border-color": "#b5452b" } },
        { selector: "edge", style: { width: "mapData(confidence, 0, 1, 0.6, 2.4)", "line-color": "#8a8574", "curve-style": "bezier", label: "data(label)", "font-size": 7, "text-rotation": "autorotate", color: "#8a8574", "text-background-color": "#f4f1ea", "text-background-opacity": 0.8, "text-background-padding": "1px" } },
        { selector: "edge[layer = 'personal']", style: { "line-style": "dashed", "line-color": "#2f4f8f", color: "#2f4f8f" } },
        { selector: "edge[layer = 'interpretation']", style: { "line-style": "dotted", "line-color": "#b5452b", color: "#b5452b" } },
        { selector: "edge[status = 'proposed']", style: { opacity: 0.45 } },
        { selector: "edge:selected", style: { width: 3, "line-color": "#16150f" } },
        { selector: ".faded", style: { opacity: 0.12 } },
      ],
      layout: { name: "cose", animate: false, nodeRepulsion: () => 9000, idealEdgeLength: () => 90, padding: 30 } as cytoscape.LayoutOptions,
    });
    cyRef.current = cy;
    cy.on("tap", "edge", (ev) => {
      const d = ev.target.data();
      setSelectedEdge({ ...d, evidence: JSON.parse(d.evidence) });
      setSelectedNode(null);
    });
    cy.on("tap", "node", (ev) => {
      const n = ev.target;
      setSelectedNode(n.data());
      setSelectedEdge(null);
      cy.elements().addClass("faded");
      n.closedNeighborhood().removeClass("faded");
    });
    cy.on("tap", (ev) => {
      if (ev.target === cy) {
        cy.elements().removeClass("faded");
        setSelectedNode(null);
        setSelectedEdge(null);
      }
    });
    cy.on("dbltap", "node", (ev) => {
      router.push(`/w/entity/${ev.target.id()}`);
    });
    return () => {
      cy.destroy();
    };
  }, [elements, router]);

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
      setNote(`${r.proposed} new relation candidate${r.proposed === 1 ? "" : "s"} proposed from world facts, attributes and canvas placement.`);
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

  const counts = data ? { nodes: data.nodes.length, edges: data.edges.length, proposed: data.edges.filter((e) => e.status === "proposed").length } : null;

  return (
    <div className="flex h-full" data-testid="graph-view">
      <div className="relative min-w-0 flex-1">
        <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 text-xs">
          <button className="btn btn-primary" onClick={propose} disabled={busy} data-testid="graph-propose">
            {busy ? "…" : "Find relation candidates"}
          </button>
          {(["world", "personal", "interpretation"] as const).map((l) => (
            <label key={l} className="flex items-center gap-1 rounded bg-paper/90 px-2 py-1">
              <input type="checkbox" checked={layers[l]} onChange={(e) => setLayers({ ...layers, [l]: e.target.checked })} /> {l}
            </label>
          ))}
          <label className="flex items-center gap-1 rounded bg-paper/90 px-2 py-1">
            <input type="checkbox" checked={showFacts} onChange={(e) => setShowFacts(e.target.checked)} /> fact nodes
          </label>
          <button className="btn btn-ghost bg-paper/90" onClick={() => cyRef.current?.fit(undefined, 30)}>
            Fit
          </button>
          <button className="btn btn-ghost bg-paper/90" onClick={clearProposed} disabled={busy || !counts?.proposed} data-testid="graph-clear-proposed">
            Clear unreviewed
          </button>
          {counts && (
            <span className="label rounded bg-paper/90 px-2 py-1" data-testid="graph-counts">
              {counts.nodes} nodes · {counts.edges} relations · {counts.proposed} proposed
            </span>
          )}
        </div>
        {note && (
          <p className="absolute bottom-3 left-3 z-10 max-w-lg rounded bg-paper/90 px-2 py-1 text-xs text-ink-2" role="status">
            {note}
          </p>
        )}
        <div ref={ref} className="h-full w-full" data-testid="graph-canvas" />
        {data && data.nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="serif max-w-md text-center text-2xl text-ink-3">No entities yet. Capture a few things, then come back to see how they relate.</p>
          </div>
        )}
      </div>
      <aside className="w-80 flex-none overflow-auto border-l border-line bg-paper-2 p-4 text-sm scrollbar-thin" data-testid="graph-side">
        {selectedEdge ? (
          <div>
            <div className="label mb-1">
              {selectedEdge.layer} · {selectedEdge.sourceKind} · {selectedEdge.status}
            </div>
            <h3 className="serif text-xl">{selectedEdge.label}</h3>
            <p className="mt-1 text-xs text-ink-2">
              {data?.nodes.find((n) => n.id === selectedEdge.source)?.label} → {data?.nodes.find((n) => n.id === selectedEdge.target)?.label}
            </p>
            <p className="mt-2 text-xs">
              Confidence <span className="font-mono">{Math.round(selectedEdge.confidence * 100)}%</span>
            </p>
            <div className="mt-3">
              <div className="label mb-1">Evidence</div>
              <pre className="whitespace-pre-wrap break-words rounded bg-paper p-2 font-mono text-[11px] leading-4">{JSON.stringify(selectedEdge.evidence, null, 1)}</pre>
            </div>
            {selectedEdge.status === "proposed" && (
              <div className="mt-3 flex gap-2">
                <button className="btn btn-primary" onClick={() => respond("accepted")} disabled={busy} data-testid="graph-accept">
                  Accept
                </button>
                <button className="btn" onClick={() => respond("rejected")} disabled={busy}>
                  Reject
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
          <div>
            <div className="kind" style={{ color: KIND_COLORS[selectedNode.kind] }}>
              {selectedNode.kind}
              {selectedNode.year ? ` · ${selectedNode.year}` : ""}
              {selectedNode.isFactNode ? " · fact node" : ""}
            </div>
            <h3 className="serif text-xl">{selectedNode.label}</h3>
            {selectedNode.coverUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={selectedNode.coverUrl} alt="" className="mt-2 w-full rounded object-cover" referrerPolicy="no-referrer" />
            )}
            <Link className="btn mt-3" href={`/w/entity/${selectedNode.id}`}>
              Open
            </Link>
            <Link className="btn btn-ghost mt-3 ml-2" href={`/w/graph?focus=${selectedNode.id}`}>
              Focus (2 hops)
            </Link>
          </div>
        ) : (
          <div className="text-xs leading-5 text-ink-2">
            <p className="serif text-lg text-ink">Three layers</p>
            <p className="mt-2">
              <span className="inline-block h-0.5 w-6 bg-ink-3 align-middle" /> <b>World</b>: verifiable facts from providers or you.
            </p>
            <p>
              <span className="inline-block h-0.5 w-6 border-t border-dashed border-accent-2 align-middle" /> <b>Personal</b>: your arrangement, groups and connectors.
            </p>
            <p>
              <span className="inline-block h-0.5 w-6 border-t border-dotted border-accent align-middle" /> <b>Interpretation</b>: hypotheses from rules or AI, faded until you accept.
            </p>
            <p className="mt-3">Click an edge to see its evidence and accept or reject it. Click a node to isolate its neighbourhood; double-click to open it.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
