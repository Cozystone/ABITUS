/**
 * MOTIVE canvas-core — spatial index over object bounds.
 * R-tree (rbush, MIT) updated incrementally per diff, as observed in tldraw's SpatialIndexManager.
 */
import RBush from "rbush";
import type { Box } from "./camera";
import type { RecordsDiff } from "./history";

export interface IndexedBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  id: string;
}

export interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function toIndexed(p: Placed): IndexedBox {
  return { id: p.id, minX: p.x, minY: p.y, maxX: p.x + p.w, maxY: p.y + p.h };
}

export class SpatialIndex {
  private tree = new RBush<IndexedBox>();
  private items = new Map<string, IndexedBox>();

  bulkLoad(items: Placed[]): void {
    this.tree.clear();
    this.items.clear();
    const boxes = items.map(toIndexed);
    this.tree.load(boxes);
    for (const b of boxes) this.items.set(b.id, b);
  }

  upsert(p: Placed): void {
    const prev = this.items.get(p.id);
    if (prev) this.tree.remove(prev);
    const b = toIndexed(p);
    this.tree.insert(b);
    this.items.set(p.id, b);
  }

  remove(id: string): void {
    const prev = this.items.get(id);
    if (!prev) return;
    this.tree.remove(prev);
    this.items.delete(id);
  }

  /** Apply a records diff for any record type carrying x/y/w/h. */
  applyDiff<T extends Placed>(d: RecordsDiff<T>): void {
    for (const id of Object.keys(d.removed)) this.remove(id);
    for (const rec of Object.values(d.added)) this.upsert(rec);
    for (const [, to] of Object.values(d.updated)) this.upsert(to);
  }

  /** Ids whose bounds intersect `box`. */
  search(box: Box): string[] {
    return this.tree
      .search({ minX: box.x, minY: box.y, maxX: box.x + box.w, maxY: box.y + box.h })
      .map((b) => b.id);
  }

  /** Ids fully contained by `box` (marquee selection). */
  contained(box: Box): string[] {
    const maxX = box.x + box.w;
    const maxY = box.y + box.h;
    return this.search(box).filter((id) => {
      const b = this.items.get(id)!;
      return b.minX >= box.x && b.minY >= box.y && b.maxX <= maxX && b.maxY <= maxY;
    });
  }

  hit(point: { x: number; y: number }): string[] {
    return this.search({ x: point.x, y: point.y, w: 0, h: 0 });
  }

  size(): number {
    return this.items.size;
  }
}
