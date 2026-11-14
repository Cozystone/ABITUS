/**
 * ABITUS canvas-core — record diffs and undo/redo.
 *
 * Independent implementation of the pattern observed in @tldraw/store 5.5.2 RecordsDiff
 * (added / updated[from,to] / removed, reversible, squashable) and HistoryManager
 * (only user-sourced changes are recorded; camera/selection are not records here).
 */

export interface ObjectRecord {
  id: string;
}

export interface RecordsDiff<T extends ObjectRecord> {
  added: Record<string, T>;
  updated: Record<string, [from: T, to: T]>;
  removed: Record<string, T>;
}

export function emptyDiff<T extends ObjectRecord>(): RecordsDiff<T> {
  return { added: {}, updated: {}, removed: {} };
}

export function isDiffEmpty<T extends ObjectRecord>(d: RecordsDiff<T>): boolean {
  return (
    Object.keys(d.added).length === 0 &&
    Object.keys(d.updated).length === 0 &&
    Object.keys(d.removed).length === 0
  );
}

export function reverseDiff<T extends ObjectRecord>(d: RecordsDiff<T>): RecordsDiff<T> {
  const updated: RecordsDiff<T>["updated"] = {};
  for (const [id, [from, to]] of Object.entries(d.updated)) updated[id] = [to, from];
  return { added: { ...d.removed }, removed: { ...d.added }, updated };
}

/** Squash `next` onto `base` (mutates and returns base). */
export function squashInto<T extends ObjectRecord>(base: RecordsDiff<T>, next: RecordsDiff<T>): RecordsDiff<T> {
  for (const [id, rec] of Object.entries(next.added)) {
    if (base.removed[id]) {
      const from = base.removed[id];
      delete base.removed[id];
      if (JSON.stringify(from) !== JSON.stringify(rec)) base.updated[id] = [from, rec];
    } else {
      base.added[id] = rec;
    }
  }
  for (const [id, [from, to]] of Object.entries(next.updated)) {
    if (base.added[id]) base.added[id] = to;
    else if (base.updated[id]) base.updated[id] = [base.updated[id][0], to];
    else base.updated[id] = [from, to];
  }
  for (const [id, rec] of Object.entries(next.removed)) {
    if (base.added[id]) delete base.added[id];
    else if (base.updated[id]) {
      const from = base.updated[id][0];
      delete base.updated[id];
      base.removed[id] = from;
    } else base.removed[id] = rec;
  }
  return base;
}

export function applyDiff<T extends ObjectRecord>(state: Map<string, T>, d: RecordsDiff<T>): Map<string, T> {
  const next = new Map(state);
  for (const id of Object.keys(d.removed)) next.delete(id);
  for (const [id, rec] of Object.entries(d.added)) next.set(id, rec);
  for (const [id, [, to]] of Object.entries(d.updated)) next.set(id, to);
  return next;
}

export function diffBetween<T extends ObjectRecord>(before: Map<string, T>, after: Map<string, T>): RecordsDiff<T> {
  const d = emptyDiff<T>();
  for (const [id, rec] of after) {
    const prev = before.get(id);
    if (!prev) d.added[id] = rec;
    else if (prev !== rec && JSON.stringify(prev) !== JSON.stringify(rec)) d.updated[id] = [prev, rec];
  }
  for (const [id, rec] of before) if (!after.has(id)) d.removed[id] = rec;
  return d;
}

export type ChangeSource = "user" | "remote" | "system";

/**
 * Undo/redo stack of reversible diffs. `pending` accumulates until `mark()` is called,
 * so a drag (many frames) becomes a single undo entry.
 */
export class History<T extends ObjectRecord> {
  private undos: RecordsDiff<T>[] = [];
  private redos: RecordsDiff<T>[] = [];
  private pending: RecordsDiff<T> = emptyDiff<T>();

  record(d: RecordsDiff<T>, source: ChangeSource = "user"): void {
    if (source !== "user" || isDiffEmpty(d)) return;
    squashInto(this.pending, d);
    if (this.redos.length) this.redos = [];
  }

  /** Close the pending entry and push it to the undo stack. */
  mark(): void {
    if (isDiffEmpty(this.pending)) return;
    this.undos.push(this.pending);
    this.pending = emptyDiff<T>();
  }

  canUndo(): boolean {
    this.mark();
    return this.undos.length > 0;
  }

  canRedo(): boolean {
    return this.redos.length > 0;
  }

  /** Returns the diff to apply (already reversed) or null. */
  undo(): RecordsDiff<T> | null {
    this.mark();
    const d = this.undos.pop();
    if (!d) return null;
    this.redos.push(d);
    return reverseDiff(d);
  }

  redo(): RecordsDiff<T> | null {
    const d = this.redos.pop();
    if (!d) return null;
    this.undos.push(d);
    return d;
  }

  counts(): { undos: number; redos: number } {
    return { undos: this.undos.length + (isDiffEmpty(this.pending) ? 0 : 1), redos: this.redos.length };
  }

  clear(): void {
    this.undos = [];
    this.redos = [];
    this.pending = emptyDiff<T>();
  }
}
