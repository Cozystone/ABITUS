import { describe, it, expect } from "vitest";
import {
  screenToPage,
  pageToScreen,
  zoomAround,
  panBy,
  cameraToFit,
  viewportPageBounds,
  nextZoomStep,
  DEFAULT_LIMITS,
} from "./camera";
import { History, diffBetween, applyDiff, reverseDiff, squashInto, emptyDiff } from "./history";
import { SpatialIndex } from "./spatial";

describe("camera", () => {
  it("screenToPage and pageToScreen are inverses", () => {
    const cam = { x: 120, y: -40, z: 1.7 };
    const p = { x: 333, y: 71 };
    const back = pageToScreen(screenToPage(p, cam), cam);
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it("zoomAround keeps the anchored page point fixed on screen", () => {
    const cam = { x: 10, y: 20, z: 1 };
    const anchor = { x: 400, y: 300 };
    const before = screenToPage(anchor, cam);
    const next = zoomAround(cam, 2.5, anchor);
    const after = screenToPage(anchor, next);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(next.z).toBe(2.5);
  });

  it("clamps zoom to limits", () => {
    const next = zoomAround({ x: 0, y: 0, z: 1 }, 1000, { x: 0, y: 0 });
    expect(next.z).toBe(DEFAULT_LIMITS.maxZoom);
    const low = zoomAround({ x: 0, y: 0, z: 1 }, 0.0001, { x: 0, y: 0 });
    expect(low.z).toBe(DEFAULT_LIMITS.minZoom);
  });

  it("panBy moves in page units scaled by zoom", () => {
    const cam = panBy({ x: 0, y: 0, z: 2 }, 100, 50);
    expect(cam.x).toBe(50);
    expect(cam.y).toBe(25);
  });

  it("cameraToFit centers the bounds", () => {
    const cam = cameraToFit({ x: 100, y: 100, w: 400, h: 200 }, 1000, 800, 0);
    const vb = viewportPageBounds(cam, 1000, 800);
    const cx = vb.x + vb.w / 2;
    const cy = vb.y + vb.h / 2;
    expect(cx).toBeCloseTo(300, 6);
    expect(cy).toBeCloseTo(200, 6);
    expect(cam.z).toBeCloseTo(2.5, 6);
  });

  it("nextZoomStep walks the step ladder", () => {
    expect(nextZoomStep(1, 1)).toBe(2);
    expect(nextZoomStep(1, -1)).toBe(0.5);
    expect(nextZoomStep(8, 1)).toBe(8);
  });
});

type Rec = { id: string; x: number; y: number; w: number; h: number };

describe("history", () => {
  it("diff/apply/reverse round-trip", () => {
    const a = new Map<string, Rec>([["1", { id: "1", x: 0, y: 0, w: 10, h: 10 }]]);
    const b = new Map<string, Rec>([
      ["1", { id: "1", x: 5, y: 0, w: 10, h: 10 }],
      ["2", { id: "2", x: 1, y: 1, w: 2, h: 2 }],
    ]);
    const d = diffBetween(a, b);
    expect(Object.keys(d.added)).toEqual(["2"]);
    expect(Object.keys(d.updated)).toEqual(["1"]);
    expect(applyDiff(a, d)).toEqual(b);
    expect(applyDiff(b, reverseDiff(d))).toEqual(a);
  });

  it("squashes a drag of many frames into one undo entry", () => {
    const h = new History<Rec>();
    let state = new Map<string, Rec>([["1", { id: "1", x: 0, y: 0, w: 1, h: 1 }]]);
    for (let i = 1; i <= 20; i++) {
      const next = new Map(state);
      next.set("1", { ...state.get("1")!, x: i });
      h.record(diffBetween(state, next));
      state = next;
    }
    h.mark();
    expect(h.counts().undos).toBe(1);
    const undo = h.undo()!;
    state = applyDiff(state, undo);
    expect(state.get("1")!.x).toBe(0);
    const redo = h.redo()!;
    state = applyDiff(state, redo);
    expect(state.get("1")!.x).toBe(20);
  });

  it("ignores non-user changes", () => {
    const h = new History<Rec>();
    const d = emptyDiff<Rec>();
    d.added["9"] = { id: "9", x: 0, y: 0, w: 1, h: 1 };
    h.record(d, "remote");
    expect(h.canUndo()).toBe(false);
  });

  it("squashInto add+remove cancels", () => {
    const base = emptyDiff<Rec>();
    const add = emptyDiff<Rec>();
    add.added["x"] = { id: "x", x: 0, y: 0, w: 1, h: 1 };
    const rem = emptyDiff<Rec>();
    rem.removed["x"] = add.added["x"];
    squashInto(base, add);
    squashInto(base, rem);
    expect(Object.keys(base.added)).toHaveLength(0);
    expect(Object.keys(base.removed)).toHaveLength(0);
  });
});

describe("spatial index", () => {
  it("finds intersecting and contained objects and updates per diff", () => {
    const idx = new SpatialIndex();
    idx.bulkLoad([
      { id: "a", x: 0, y: 0, w: 10, h: 10 },
      { id: "b", x: 100, y: 100, w: 10, h: 10 },
    ]);
    expect(idx.search({ x: 5, y: 5, w: 1, h: 1 })).toEqual(["a"]);
    expect(idx.contained({ x: -1, y: -1, w: 200, h: 200 }).sort()).toEqual(["a", "b"]);
    const d = emptyDiff<Rec>();
    d.updated["b"] = [
      { id: "b", x: 100, y: 100, w: 10, h: 10 },
      { id: "b", x: 2, y: 2, w: 1, h: 1 },
    ];
    idx.applyDiff(d);
    expect(idx.search({ x: 0, y: 0, w: 5, h: 5 }).sort()).toEqual(["a", "b"]);
    idx.remove("a");
    expect(idx.size()).toBe(1);
  });

  it("handles 10k objects quickly", () => {
    const idx = new SpatialIndex();
    const items = Array.from({ length: 10000 }, (_, i) => ({ id: String(i), x: (i % 100) * 50, y: Math.floor(i / 100) * 50, w: 39, h: 39 }));
    const t0 = performance.now();
    idx.bulkLoad(items);
    const hits = idx.search({ x: 0, y: 0, w: 499, h: 499 });
    const dt = performance.now() - t0;
    expect(hits.length).toBe(100);
    expect(dt).toBeLessThan(500);
  });
});
