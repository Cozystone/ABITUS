"use client";
import { useT } from "@/components/shell/ShellContext";

/**
 * MOTIVE Infinite Canvas — DOM-rendered objects on a transformed layer, own camera math (canvas-core),
 * reversible-diff history, R-tree culling, debounced batch persistence (350 ms, flushed on unload).
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  type Camera,
  type Box,
  DEFAULT_LIMITS,
  screenToPage,
  panBy,
  zoomByWheel,
  zoomAround,
  nextZoomStep,
  cameraToFit,
  viewportPageBounds,
  unionBoxes,
  History,
  diffBetween,
  applyDiff,
  SpatialIndex,
  type RecordsDiff,
} from "@/lib/canvas-core";
import type { CanvasObject, Entity } from "@/lib/db/schema";
import { api, KIND_COLORS } from "@/lib/client";
import { KIND_LABEL } from "@/lib/capture/classify";

type Obj = CanvasObject & { [key: string]: unknown };
type Patch = Partial<Pick<Obj, "x" | "y" | "w" | "h" | "rotation" | "zIndex" | "parentId" | "props">> & { id: string };

const PERSIST_MS = 350;
const CULL_THRESHOLD = 120;

function uid(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
}

function boxOf(o: Obj): Box {
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}

export function CanvasEditor({
  canvasId,
  name,
  initialCamera,
  initialObjects,
  entities,
}: {
  canvasId: string;
  name: string;
  initialCamera: Camera;
  initialObjects: CanvasObject[];
  entities: Entity[];
}) {
  const { t } = useT();
  const [objects, setObjects] = useState<Map<string, Obj>>(() => new Map(initialObjects.map((o) => [o.id, o as Obj])));
  const [camera, setCamera] = useState<Camera>(initialCamera);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [pickerQ, setPickerQ] = useState("");
  const [proposal, setProposal] = useState<Map<string, { x: number; y: number }> | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "pending" | "saving" | "error">("saved");
  const [viewport, setViewport] = useState({ w: 1200, h: 800 });
  const [, setHistoryTick] = useState(0);

  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const containerRef = useRef<HTMLDivElement>(null);
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const history = useRef(new History<Obj>()).current;
  const index = useRef(new SpatialIndex()).current;
  const spacePressed = useRef(false);

  // ---------- persistence queue ----------
  const queue = useRef<{ creates: Map<string, Obj>; patches: Map<string, Patch>; deletes: Set<string>; camera?: Camera }>({ creates: new Map(), patches: new Map(), deletes: new Set() });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(
    async (keepalive = false) => {
      const q = queue.current;
      if (!q.creates.size && !q.patches.size && !q.deletes.size && !q.camera) return;
      const body = {
        creates: [...q.creates.values()].map(({ id, entityId, kind, x, y, w, h, rotation, zIndex, parentId, props }) => ({ id, entityId, kind, x, y, w, h, rotation, zIndex, parentId, props })),
        patches: [...q.patches.values()],
        deletes: [...q.deletes],
        camera: q.camera,
      };
      queue.current = { creates: new Map(), patches: new Map(), deletes: new Set() };
      setSaveState("saving");
      try {
        await fetch(`/api/canvas/${canvasId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    },
    [canvasId],
  );

  const schedule = useCallback(() => {
    setSaveState("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(), PERSIST_MS);
  }, [flush]);

  useEffect(() => {
    const onUnload = () => {
      flush(true);
    };
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("pagehide", onUnload);
      flush(true);
    };
  }, [flush]);

  // ---------- state mutation with history + index + queue ----------
  const commit = useCallback(
    (next: Map<string, Obj>, source: "user" | "system" = "user") => {
      const prev = objectsRef.current;
      const diff = diffBetween(prev, next);
      history.record(diff, source);
      index.applyDiff(diff as RecordsDiff<Obj>);
      enqueueDiff(diff);
      objectsRef.current = next;
      setObjects(next);
      setHistoryTick((t) => t + 1);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function enqueueDiff(diff: RecordsDiff<Obj>) {
    const q = queue.current;
    for (const [id, rec] of Object.entries(diff.added)) {
      q.deletes.delete(id);
      q.creates.set(id, rec);
    }
    for (const [id, [, to]] of Object.entries(diff.updated)) {
      if (q.creates.has(id)) q.creates.set(id, to);
      else q.patches.set(id, { id, x: to.x, y: to.y, w: to.w, h: to.h, rotation: to.rotation, zIndex: to.zIndex, parentId: to.parentId, props: to.props });
    }
    for (const id of Object.keys(diff.removed)) {
      if (q.creates.has(id)) q.creates.delete(id);
      else {
        q.patches.delete(id);
        q.deletes.add(id);
      }
    }
    schedule();
  }

  const updateCamera = useCallback(
    (c: Camera) => {
      cameraRef.current = c;
      setCamera(c);
      queue.current.camera = c;
      schedule();
    },
    [schedule],
  );

  useEffect(() => {
    index.bulkLoad([...objects.values()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewport({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setViewport({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // ---------- helpers ----------
  const withChildren = useCallback((ids: Set<string>): Set<string> => {
    const out = new Set(ids);
    for (const o of objectsRef.current.values()) if (o.parentId && ids.has(o.parentId)) out.add(o.id);
    return out;
  }, []);

  function patchMany(ids: Iterable<string>, fn: (o: Obj) => Partial<Obj>) {
    const next = new Map(objectsRef.current);
    for (const id of ids) {
      const o = next.get(id);
      if (o) next.set(id, { ...o, ...fn(o) });
    }
    commit(next);
  }

  function deleteSelected() {
    const ids = withChildren(selectionRef.current);
    if (!ids.size) return;
    const next = new Map(objectsRef.current);
    for (const id of ids) next.delete(id);
    commit(next);
    history.mark();
    setSelection(new Set());
  }

  function undo() {
    const d = history.undo();
    if (!d) return;
    const next = applyDiff(objectsRef.current, d);
    index.applyDiff(d);
    enqueueDiff(d);
    objectsRef.current = next;
    setObjects(next);
    setHistoryTick((t) => t + 1);
  }

  function redo() {
    const d = history.redo();
    if (!d) return;
    const next = applyDiff(objectsRef.current, d);
    index.applyDiff(d);
    enqueueDiff(d);
    objectsRef.current = next;
    setObjects(next);
    setHistoryTick((t) => t + 1);
  }

  function group() {
    const ids = [...selectionRef.current].filter((id) => objectsRef.current.get(id)?.kind !== "group");
    if (ids.length < 2) return;
    const boxes = ids.map((id) => boxOf(objectsRef.current.get(id)!));
    const u = unionBoxes(boxes)!;
    const gid = uid("obj");
    const next = new Map(objectsRef.current);
    const now = new Date();
    next.set(gid, { id: gid, canvasId, entityId: null, kind: "group", x: u.x - 16, y: u.y - 40, w: u.w + 32, h: u.h + 56, rotation: 0, zIndex: -1, parentId: null, props: { label: "Group" }, createdAt: now, updatedAt: now });
    for (const id of ids) next.set(id, { ...next.get(id)!, parentId: gid });
    commit(next);
    history.mark();
    setSelection(new Set([gid]));
  }

  function ungroup() {
    const gids = [...selectionRef.current].filter((id) => objectsRef.current.get(id)?.kind === "group");
    if (!gids.length) return;
    const next = new Map(objectsRef.current);
    const freed = new Set<string>();
    for (const o of next.values()) if (o.parentId && gids.includes(o.parentId)) {
      next.set(o.id, { ...o, parentId: null });
      freed.add(o.id);
    }
    for (const g of gids) next.delete(g);
    commit(next);
    history.mark();
    setSelection(freed);
  }

  function addNote(at?: { x: number; y: number }) {
    const vb = viewportPageBounds(cameraRef.current, viewport.w, viewport.h);
    const id = uid("obj");
    const now = new Date();
    const next = new Map(objectsRef.current);
    next.set(id, { id, canvasId, entityId: null, kind: "note", x: at?.x ?? vb.x + vb.w / 2 - 120, y: at?.y ?? vb.y + vb.h / 2 - 60, w: 240, h: 140, rotation: 0, zIndex: 1, parentId: null, props: { text: "" }, createdAt: now, updatedAt: now });
    commit(next);
    history.mark();
    setSelection(new Set([id]));
    setEditingNote(id);
  }

  function addSection() {
    const vb = viewportPageBounds(cameraRef.current, viewport.w, viewport.h);
    const id = uid("obj");
    const now = new Date();
    const next = new Map(objectsRef.current);
    next.set(id, { id, canvasId, entityId: null, kind: "section", x: vb.x + 80, y: vb.y + 80, w: Math.max(400, vb.w * 0.5), h: Math.max(300, vb.h * 0.5), rotation: 0, zIndex: -2, parentId: null, props: { label: "Research section" }, createdAt: now, updatedAt: now });
    commit(next);
    history.mark();
    setSelection(new Set([id]));
  }

  function addEntity(e: Entity) {
    const vb = viewportPageBounds(cameraRef.current, viewport.w, viewport.h);
    const id = uid("obj");
    const now = new Date();
    const isText = e.kind === "text" || e.kind === "note";
    const next = new Map(objectsRef.current);
    next.set(id, { id, canvasId, entityId: e.id, kind: "entity", x: vb.x + vb.w / 2 - 120 + (Math.random() - 0.5) * 80, y: vb.y + vb.h / 2 - 120 + (Math.random() - 0.5) * 80, w: isText ? 320 : 240, h: isText ? 200 : 280, rotation: 0, zIndex: 0, parentId: null, props: {}, createdAt: now, updatedAt: now });
    commit(next);
    history.mark();
    setSelection(new Set([id]));
    setPicker(false);
  }

  async function connectSelected() {
    const ids = [...selectionRef.current].filter((id) => objectsRef.current.get(id)?.kind === "entity");
    if (ids.length !== 2) return;
    const [a, b] = ids;
    const id = uid("obj");
    const now = new Date();
    const next = new Map(objectsRef.current);
    next.set(id, { id, canvasId, entityId: null, kind: "connector", x: 0, y: 0, w: 1, h: 1, rotation: 0, zIndex: 2, parentId: null, props: { from: a, to: b }, createdAt: now, updatedAt: now });
    commit(next);
    history.mark();
    const ea = objectsRef.current.get(a)?.entityId, eb = objectsRef.current.get(b)?.entityId;
    if (ea && eb) await api("/api/relations", { method: "POST", json: { fromEntityId: ea, toEntityId: eb, predicate: "connected", layer: "personal", note: "canvas connector" } }).catch(() => {});
  }

  function zoomToFit() {
    const boxes = [...objectsRef.current.values()].filter((o) => o.kind !== "connector").map(boxOf);
    const u = unionBoxes(boxes);
    if (!u) return updateCamera({ x: 0, y: 0, z: 1 });
    updateCamera(cameraToFit(u, viewport.w, viewport.h, 80));
  }

  /** AI/auto layout is a proposal only: group by kind into columns; the user applies or discards. */
  function suggestArrangement() {
    const objs = [...objectsRef.current.values()].filter((o) => o.kind === "entity" && !o.parentId);
    if (!objs.length) return;
    const byKind = new Map<string, Obj[]>();
    for (const o of objs) {
      const k = entityMap.get(o.entityId!)?.kind ?? "object";
      byKind.set(k, [...(byKind.get(k) ?? []), o]);
    }
    const u = unionBoxes(objs.map(boxOf))!;
    const prop = new Map<string, { x: number; y: number }>();
    let col = 0;
    for (const [, list] of byKind) {
      list.forEach((o, i) => prop.set(o.id, { x: u.x + col * 300, y: u.y + i * (o.h + 24) }));
      col++;
    }
    setProposal(prop);
  }

  function applyProposal() {
    if (!proposal) return;
    patchMany(proposal.keys(), (o) => proposal.get(o.id)!);
    history.mark();
    setProposal(null);
  }

  // ---------- pointer handling ----------
  const drag = useRef<null | { kind: "pan"; start: { x: number; y: number }; cam: Camera } | { kind: "move"; ids: Set<string>; start: { x: number; y: number }; origin: Map<string, { x: number; y: number }> } | { kind: "marquee"; start: { x: number; y: number }; additive: boolean } | { kind: "resize"; id: string; start: { x: number; y: number }; origin: Obj }>(null);

  function screenPoint(e: React.PointerEvent | PointerEvent) {
    const r = containerRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDownBackground(e: React.PointerEvent) {
    if (e.button === 1 || spacePressed.current || e.button === 2) {
      drag.current = { kind: "pan", start: screenPoint(e), cam: cameraRef.current };
    } else if (e.button === 0) {
      const sp = screenPoint(e);
      drag.current = { kind: "marquee", start: screenToPage(sp, cameraRef.current), additive: e.shiftKey };
      if (!e.shiftKey) setSelection(new Set());
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setEditingNote(null);
  }

  function onPointerDownObject(e: React.PointerEvent, id: string) {
    e.stopPropagation();
    if (e.button === 1 || spacePressed.current) return onPointerDownBackground(e);
    if (e.button !== 0) return;
    let sel = new Set(selectionRef.current);
    if (e.shiftKey) {
      if (sel.has(id)) sel.delete(id);
      else sel.add(id);
    } else if (!sel.has(id)) sel = new Set([id]);
    setSelection(sel);
    selectionRef.current = sel;
    const ids = withChildren(sel);
    const origin = new Map<string, { x: number; y: number }>();
    for (const i of ids) {
      const o = objectsRef.current.get(i);
      if (o) origin.set(i, { x: o.x, y: o.y });
    }
    drag.current = { kind: "move", ids, start: screenPoint(e), origin };
    containerRef.current!.setPointerCapture(e.pointerId);
    if (editingNote !== id) setEditingNote(null);
  }

  function onPointerDownResize(e: React.PointerEvent, id: string) {
    e.stopPropagation();
    const o = objectsRef.current.get(id);
    if (!o) return;
    drag.current = { kind: "resize", id, start: screenPoint(e), origin: o };
    containerRef.current!.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const sp = screenPoint(e);
    if (d.kind === "pan") {
      updateCamera({ ...d.cam, x: d.cam.x + (sp.x - d.start.x) / d.cam.z, y: d.cam.y + (sp.y - d.start.y) / d.cam.z });
    } else if (d.kind === "move") {
      const dx = (sp.x - d.start.x) / cameraRef.current.z;
      const dy = (sp.y - d.start.y) / cameraRef.current.z;
      const snap = e.altKey ? 1 : 8;
      patchMany(d.ids, (o) => {
        const og = d.origin.get(o.id)!;
        return { x: Math.round((og.x + dx) / snap) * snap, y: Math.round((og.y + dy) / snap) * snap };
      });
    } else if (d.kind === "marquee") {
      const p = screenToPage(sp, cameraRef.current);
      const box = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) };
      setMarquee(box);
      const hit = new Set(index.contained(box).filter((id) => objectsRef.current.get(id)?.kind !== "connector"));
      setSelection(d.additive ? new Set([...selectionRef.current, ...hit]) : hit);
    } else if (d.kind === "resize") {
      const dx = (sp.x - d.start.x) / cameraRef.current.z;
      const dy = (sp.y - d.start.y) / cameraRef.current.z;
      const keepRatio = e.shiftKey || (d.origin.kind === "entity" && !!entityMap.get(d.origin.entityId!)?.coverUrl);
      let w = Math.max(80, d.origin.w + dx);
      let h = Math.max(60, d.origin.h + dy);
      if (keepRatio) {
        const r = d.origin.h / d.origin.w;
        h = Math.max(60, w * r);
        w = h / r;
      }
      patchMany([d.id], () => ({ w, h }));
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    setMarquee(null);
    if (d && (d.kind === "move" || d.kind === "resize")) history.mark();
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onWheel(e: React.WheelEvent) {
    const sp = screenPoint(e as unknown as React.PointerEvent);
    if (e.ctrlKey || e.metaKey) {
      updateCamera(zoomByWheel(cameraRef.current, e.deltaY, sp, DEFAULT_LIMITS, 0.01));
    } else {
      updateCamera(panBy(cameraRef.current, -e.deltaX, -e.deltaY));
    }
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const prevent = (e: WheelEvent) => e.preventDefault();
    el.addEventListener("wheel", prevent, { passive: false });
    return () => el.removeEventListener("wheel", prevent);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const typing = target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable;
      if (e.code === "Space" && !typing) spacePressed.current = true;
      if (typing) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((mod && e.key.toLowerCase() === "y") || (mod && e.shiftKey && e.key.toLowerCase() === "z")) { e.preventDefault(); redo(); }
      else if (mod && e.key.toLowerCase() === "a") { e.preventDefault(); setSelection(new Set([...objectsRef.current.keys()].filter((id) => objectsRef.current.get(id)?.kind !== "connector"))); }
      else if (mod && e.key.toLowerCase() === "g" && e.shiftKey) { e.preventDefault(); ungroup(); }
      else if (mod && e.key.toLowerCase() === "g") { e.preventDefault(); group(); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSelected(); }
      else if (e.key === "Escape") { setSelection(new Set()); setProposal(null); setPicker(false); }
      else if (e.key.toLowerCase() === "f") zoomToFit();
      else if (e.key === "0") updateCamera(zoomAround(cameraRef.current, 1, { x: viewport.w / 2, y: viewport.h / 2 }));
      else if (e.key === "=" || e.key === "+") updateCamera(zoomAround(cameraRef.current, nextZoomStep(cameraRef.current.z, 1), { x: viewport.w / 2, y: viewport.h / 2 }));
      else if (e.key === "-") updateCamera(zoomAround(cameraRef.current, nextZoomStep(cameraRef.current.z, -1), { x: viewport.w / 2, y: viewport.h / 2 }));
      else if (e.key.toLowerCase() === "n") addNote();
      else if (e.key.toLowerCase() === "c") connectSelected();
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") spacePressed.current = false;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport]);

  // ---------- render ----------
  const all = [...objects.values()];
  const visibleIds = useMemo(() => {
    if (all.length < CULL_THRESHOLD) return null;
    const vb = viewportPageBounds(camera, viewport.w, viewport.h);
    const margin = 200 / camera.z;
    return new Set(index.search({ x: vb.x - margin, y: vb.y - margin, w: vb.w + margin * 2, h: vb.h + margin * 2 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, viewport, objects]);
  const rendered = all
    .filter((o) => o.kind === "connector" || !visibleIds || visibleIds.has(o.id) || selection.has(o.id))
    .sort((a, b) => a.zIndex - b.zIndex);
  const selBoxes = [...selection].map((id) => objects.get(id)).filter((o): o is Obj => !!o && o.kind !== "connector").map(boxOf);
  const selUnion = unionBoxes(selBoxes);
  const counts = history.counts();
  const pickerList = entities.filter((e) => !pickerQ || e.title.toLowerCase().includes(pickerQ.toLowerCase()) || e.kind.includes(pickerQ.toLowerCase())).slice(0, 60);

  return (
    <div className="relative flex h-full flex-col" data-testid="canvas-editor">
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper px-3 py-1.5 text-xs">
        <span className="serif text-base">{name}</span>
        <span className="label">{all.filter((o) => o.kind !== "connector").length} objects</span>
        <span className="mx-1 h-4 w-px bg-line" />
        <button className="btn btn-ghost" onClick={() => setPicker((p) => !p)} data-testid="canvas-add-from-archive">
          {t("board.fromArchive")}
        </button>
        <button className="btn btn-ghost" onClick={() => addNote()} title="N">
          {t("board.note")}
        </button>
        <button className="btn btn-ghost" onClick={addSection}>
          {t("board.section")}
        </button>
        <button className="btn btn-ghost" onClick={group} disabled={selection.size < 2} title="Ctrl+G" data-testid="canvas-group">
          {t("board.group")}
        </button>
        <button className="btn btn-ghost" onClick={ungroup} disabled={![...selection].some((id) => objects.get(id)?.kind === "group")} title="Ctrl+Shift+G">
          {t("board.ungroup")}
        </button>
        <button className="btn btn-ghost" onClick={connectSelected} disabled={[...selection].filter((id) => objects.get(id)?.kind === "entity").length !== 2} title="C">
          {t("board.connect")}
        </button>
        <button className="btn btn-ghost" onClick={deleteSelected} disabled={!selection.size} title="Delete">
          {t("board.delete")}
        </button>
        <span className="mx-1 h-4 w-px bg-line" />
        <button className="btn btn-ghost" onClick={undo} disabled={!counts.undos} title="Ctrl+Z" data-testid="canvas-undo">
          {t("board.undo")}
        </button>
        <button className="btn btn-ghost" onClick={redo} disabled={!counts.redos} title="Ctrl+Y">
          {t("board.redo")}
        </button>
        <span className="mx-1 h-4 w-px bg-line" />
        <button className="btn btn-ghost" onClick={() => updateCamera(zoomAround(camera, nextZoomStep(camera.z, -1), { x: viewport.w / 2, y: viewport.h / 2 }))}>
          −
        </button>
        <span className="w-12 text-center font-mono" data-testid="canvas-zoom">
          {Math.round(camera.z * 100)}%
        </span>
        <button className="btn btn-ghost" onClick={() => updateCamera(zoomAround(camera, nextZoomStep(camera.z, 1), { x: viewport.w / 2, y: viewport.h / 2 }))}>
          +
        </button>
        <button className="btn btn-ghost" onClick={zoomToFit} title="F">
          {t("board.fit")}
        </button>
        <span className="mx-1 h-4 w-px bg-line" />
        <button className="btn btn-ghost" onClick={suggestArrangement} disabled={!!proposal}>
          {t("board.suggest")}
        </button>
        {proposal && (
          <>
            <button className="btn btn-primary" onClick={applyProposal} data-testid="canvas-apply-proposal">
              {t("board.apply")}
            </button>
            <button className="btn btn-ghost" onClick={() => setProposal(null)}>
              {t("board.discard")}
            </button>
          </>
        )}
        <span className={`label ml-auto ${saveState === "error" ? "text-accent" : ""}`} data-testid="canvas-save-state">
          {saveState === "saved" ? t("board.saved") : saveState === "pending" ? t("board.unsaved") : saveState === "saving" ? t("board.saving") : t("board.failed")}
        </span>
      </div>

      {picker && (
        <div className="absolute left-3 top-12 z-30 max-h-[70vh] w-80 overflow-auto card p-2 shadow-[var(--shadow-1)] scrollbar-thin" data-testid="canvas-picker">
          <input className="input mb-2" placeholder={t("board.filter")} value={pickerQ} onChange={(e) => setPickerQ(e.target.value)} autoFocus />
          {pickerList.length === 0 && <p className="p-2 text-xs text-ink-2">Nothing in the archive matches.</p>}
          {pickerList.map((e) => (
            <button key={e.id} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-surface-2" onClick={() => addEntity(e)} data-testid="canvas-picker-item">
              <span className="h-2 w-2 flex-none rounded-full" style={{ background: KIND_COLORS[e.kind] }} />
              <span className="truncate">{e.title}</span>
              <span className="kind ml-auto">{e.kind}</span>
            </button>
          ))}
        </div>
      )}

      <div
        ref={containerRef}
        className="canvas-grid relative min-h-0 flex-1 cursor-default overflow-hidden bg-paper select-none"
        style={{ backgroundSize: `${24 * camera.z}px ${24 * camera.z}px`, backgroundPosition: `${camera.x * camera.z}px ${camera.y * camera.z}px`, touchAction: "none" }}
        onPointerDown={onPointerDownBackground}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) addNote(screenToPage(screenPoint(e as unknown as React.PointerEvent), cameraRef.current));
        }}
        data-testid="canvas-surface"
      >
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${camera.z}) translate(${camera.x}px, ${camera.y}px)` }}>
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={1} height={1}>
            {rendered
              .filter((o) => o.kind === "connector")
              .map((o) => {
                const a = objects.get((o.props as { from: string }).from);
                const b = objects.get((o.props as { to: string }).to);
                if (!a || !b) return null;
                return <line key={o.id} x1={a.x + a.w / 2} y1={a.y + a.h / 2} x2={b.x + b.w / 2} y2={b.y + b.h / 2} stroke="var(--ink-3)" strokeWidth={1.5 / camera.z} strokeDasharray={`${6 / camera.z} ${4 / camera.z}`} />;
              })}
          </svg>
          {rendered
            .filter((o) => o.kind !== "connector")
            .map((o) => (
              <CanvasObjectView
                key={o.id}
                o={o}
                entity={o.entityId ? entityMap.get(o.entityId) : undefined}
                selected={selection.has(o.id)}
                editing={editingNote === o.id}
                proposed={proposal?.get(o.id)}
                zoom={camera.z}
                onPointerDown={(e) => onPointerDownObject(e, o.id)}
                onResizeDown={(e) => onPointerDownResize(e, o.id)}
                onEdit={() => setEditingNote(o.id)}
                onText={(text) => patchMany([o.id], (x) => ({ props: { ...x.props, text } }))}
                onLabel={(label) => patchMany([o.id], (x) => ({ props: { ...x.props, label } }))}
                onCommit={() => history.mark()}
              />
            ))}
          {selUnion && selection.size > 1 && (
            <div className="pointer-events-none absolute border border-dashed border-accent-2" style={{ left: selUnion.x - 6, top: selUnion.y - 6, width: selUnion.w + 12, height: selUnion.h + 12, borderWidth: 1 / camera.z }} />
          )}
          {marquee && <div className="pointer-events-none absolute bg-accent-2/10 border border-accent-2" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: 1 / camera.z }} />}
        </div>
        {all.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="serif max-w-md text-center text-2xl text-ink-3">An empty surface. Capture something above, or add from your archive. Scroll to pan, Ctrl+scroll to zoom, double-click for a note.</p>
          </div>
        )}
      </div>
      <div className="flex items-center gap-4 border-t border-line bg-paper px-3 py-1 text-[11px] text-ink-3">
        <span>Scroll: pan · Ctrl+scroll: zoom · Space/middle drag: pan · Shift+click: multi-select · Drag on empty: marquee · Alt while dragging: no snap</span>
        <span className="ml-auto font-mono">{selection.size ? `${selection.size} selected` : ""}</span>
      </div>
    </div>
  );
}

/** Memoised so a drag re-renders only the moving cards, not every object on the canvas. */
const CanvasObjectView = memo(function CanvasObjectView({
  o,
  entity,
  selected,
  editing,
  proposed,
  zoom,
  onPointerDown,
  onResizeDown,
  onEdit,
  onText,
  onLabel,
  onCommit,
}: {
  o: Obj;
  entity?: Entity;
  selected: boolean;
  editing: boolean;
  proposed?: { x: number; y: number };
  zoom: number;
  onPointerDown: (e: React.PointerEvent) => void;
  onResizeDown: (e: React.PointerEvent) => void;
  onEdit: () => void;
  onText: (t: string) => void;
  onLabel: (t: string) => void;
  onCommit: () => void;
}) {
  const style: React.CSSProperties = { left: o.x, top: o.y, width: o.w, height: o.h, transform: o.rotation ? `rotate(${o.rotation}deg)` : undefined, zIndex: selected ? 1000 : o.zIndex + 10 };
  const ring = selected ? "outline outline-2 outline-accent-2 outline-offset-2" : "";
  const handle = selected && (
    <div className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border border-paper bg-accent-2" onPointerDown={onResizeDown} style={{ transform: `scale(${1 / zoom})`, transformOrigin: "bottom right" }} data-testid="canvas-resize-handle" />
  );
  const ghost = proposed && (
    <div className="pointer-events-none absolute rounded border border-dashed border-accent" style={{ left: proposed.x - o.x, top: proposed.y - o.y, width: o.w, height: o.h }} />
  );

  if (o.kind === "group" || o.kind === "section") {
    const label = (o.props as { label?: string }).label ?? "";
    return (
      <div className={`absolute rounded ${o.kind === "group" ? "border border-dashed border-ink-3 bg-paper-2/40" : "border border-line bg-paper-2/70"} ${ring}`} style={style} onPointerDown={onPointerDown} data-testid={`canvas-object-${o.kind}`} data-object-id={o.id}>
        <input
          className="label absolute left-2 top-1 w-[calc(100%-1rem)] bg-transparent outline-none"
          value={label}
          onChange={(e) => onLabel(e.target.value)}
          onBlur={onCommit}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={`${o.kind} label`}
        />
        {handle}
        {ghost}
      </div>
    );
  }
  if (o.kind === "note") {
    const text = (o.props as { text?: string }).text ?? "";
    return (
      <div className={`absolute rounded bg-[#f7f0c8] p-3 text-[13px] leading-5 text-[#2a2614] shadow-[var(--shadow-1)] ${ring}`} style={style} onPointerDown={onPointerDown} onDoubleClick={onEdit} data-testid="canvas-object-note" data-object-id={o.id}>
        {editing ? (
          <textarea className="h-full w-full resize-none bg-transparent outline-none" value={text} autoFocus onChange={(e) => onText(e.target.value)} onBlur={onCommit} onPointerDown={(e) => e.stopPropagation()} />
        ) : (
          <div className="h-full w-full overflow-hidden whitespace-pre-wrap">{text || <span className="text-ink-3">Double-click to write</span>}</div>
        )}
        {handle}
        {ghost}
      </div>
    );
  }
  const e = entity;
  const isText = e && (e.kind === "text" || e.kind === "note");
  const text = isText ? ((e.attributes as { text?: string }).text ?? e.description ?? e.title) : null;
  return (
    <div className={`absolute flex flex-col overflow-hidden rounded-[var(--r-2)] bg-bg shadow-[var(--shadow-2)] ${ring}`} style={style} onPointerDown={onPointerDown} data-testid="canvas-object-entity" data-object-id={o.id}>
      {e?.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={e.coverUrl} alt="" className="min-h-0 flex-1 w-full object-cover" draggable={false} referrerPolicy="no-referrer" loading="lazy" />
      ) : text ? (
        <div className="serif min-h-0 flex-1 overflow-hidden p-4 text-[15px] leading-6">{text}</div>
      ) : (
        <div className="serif flex min-h-0 flex-1 items-end bg-surface p-3 text-xl leading-tight text-ink">{e?.title ?? "Missing"}</div>
      )}
      <div className="flex-none border-t border-line px-2 py-1.5">
        <div className="kind" style={{ color: KIND_COLORS[e?.kind ?? "object"] }}>
          {e ? KIND_LABEL[e.kind] : "?"}
          {e?.year ? ` · ${e.year}` : ""}
        </div>
        <div className="truncate text-xs font-medium">
          {e ? (
            <Link href={`/w/entity/${e.id}`} onPointerDown={(ev) => ev.stopPropagation()} className="hover:underline">
              {e.title}
            </Link>
          ) : (
            o.entityId
          )}
        </div>
      </div>
      {handle}
      {ghost}
    </div>
  );
});
