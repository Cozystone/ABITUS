# REA Evidence — tldraw (Group A: Infinite Canvas)

- **Target**: `tldraw` 5.5.2 / `@tldraw/editor` 5.5.2 / `@tldraw/store` 5.5.2 (npm shipped artifacts)
- **Target version**: 5.5.2 (package.json). License: "SEE LICENSE IN LICENSE.md" (tldraw license: free with watermark, commercial license required to remove it). MIT-era code reading only; **no code is copied into MOTIVE**.
- **Mechanisms**: coordinate system & camera, record store + diff model, undo/redo, spatial index, local persistence.
- **Analysis method**: REA `analyze_javascript_application` (static, inert parse) on the shipped ESM output, followed by targeted reading of the inventoried files REA identified. No execution of tldraw occurred.
- **Actual REA tool invocation**:
  - `analyze_javascript_application {input_path: ".../tldraw-editor-5.5.2/package", format: "directory", detail: "summary", source_paths: [package.json, dist-esm/lib/editor/Editor.mjs, …managers/InputsManager, HistoryManager, SnapManager, SpatialIndexManager, RBushIndex, TickManager, ClickManager, config/createTLStore, TLEditorSnapshot, TLSessionStateSnapshot, hooks/useLocalStore, utils/getPointerInfo, derivations/*]}` → parent `ev_69ae5db43195a8ba09268e03e6e90f42690209008b1600ae2326a52ce15df72e` (16 files parsed, 43,343 AST nodes, 379 findings; artifact sha256 `184ed2f5…81e57`)
  - `analyze_javascript_application` on `@tldraw/store` (Store.mjs, RecordsDiff.mjs, StoreQueries.mjs, StoreSchema.mjs, StoreSideEffects.mjs, migrate.mjs, AtomMap.mjs, executeQuery.mjs) → parent `ev_9df4f8f67e6730c7e7be792f860a94ea1df4fa9c247f87141e52f763995750a6` (8 files, 8,803 AST nodes; artifact sha256 `4abdb432…792e7`)
- **Evidence files**: `research/rea/_phase0/evidence-bundle.json` (records above), target tree at `research/targets/tldraw-editor-5.5.2/`, `research/targets/tldraw-store-5.5.2/` (git-ignored, reproducible with `npm pack`).

## Observed behavior (from shipped source, line references are to dist-esm)

### 1. Coordinate system and camera
- The camera is **a record in the store** (`TLCamera {x, y, z}`), not component state. `screenToPage` (Editor.mjs:3088) is: `page = (screen - screenBounds.origin) / z - camera.xy`. So camera x/y is a page-space offset applied *after* dividing by zoom. `pageToScreen` is the inverse.
- `_setCamera` (Editor.mjs:2507) constrains the camera (`getConstrainedCamera`), writes it with `history: "ignore"` (camera moves never enter undo), then re-derives the pointer's page point and ticks camera state. Camera options carry `zoomSteps` (min = first, max = last), `zoomSpeed`, `panSpeed`, `wheelBehavior`, `isLocked`, and optional `constraints` with padding and fit behaviors (`initialZoom`, `baseZoom`).
- Pointer input is normalized by `InputsManager` into a per-frame `currentScreenPoint` / `currentPagePoint`; shapes never read raw DOM events.

### 2. Record store and diffs
- `Store.put/remove/get/listen/applyDiff/extractingChanges/getStoreSnapshot/loadStoreSnapshot/migrateSnapshot/atomic` (Store.mjs:257–781). Every record has `id` + `typeName`; record types declare a `scope` of `document | session | presence` (StoreSchema.mjs). Only `document` scope is persisted/synced.
- A change is a `RecordsDiff {added, updated: {[id]: [from, to]}, removed}`; `reverseRecordsDiff` swaps added/removed and flips tuples; `squashRecordDiffs` merges a sequence (RecordsDiff.mjs:1–40). Migrations are versioned per record type (`com.tldraw.<type>` sequences) and run on snapshot load.

### 3. Undo / redo
- `HistoryManager` installs a store history interceptor; only `source === "user"` entries are recorded (HistoryManager.mjs:34). It accumulates a `pendingDiff`, pushes to an undo stack on `mark()`, and has states `Recording | RecordingPreserveRedoStack | Paused`. Undo = apply reversed diff. Non-user changes (remote, camera) are excluded by design.

### 4. Spatial index
- `SpatialIndexManager` keeps an **RBush R-tree** of page bounds per shape, rebuilt from scratch on page change and otherwise updated incrementally from `store.query.filterHistory("shape").getDiffSince(epoch)` inside a `computed` (SpatialIndexManager.mjs:30–50). Comment in RBushIndex.mjs: per-item mutation measured faster than bulk rebuild even at ~10% churn. Viewport culling and hit testing query this tree.

### 5. Local persistence
- `useLocalStore` → `TLLocalSyncClient` → `LocalIndexedDb` (via `idb`). Writes are throttled at **350 ms** (`PERSIST_THROTTLE_MS`), retried at 10 s on error, flushed on unmount; cross-tab coordination via `BroadcastChannel`. Assets (images) are stored as blobs in IndexedDB and resolved to object URLs (`asset:` prefix). DB name index key `TLDRAW_DB_NAME_INDEX_v2`.

## Confirmed findings (observed in shipped artifact)
1. Camera as store record with history-ignored writes.
2. screen↔page transform formula.
3. Record scope separation (document/session/presence).
4. Diff-based undo keyed on change source.
5. R-tree spatial index updated incrementally from store diffs.
6. Throttled IndexedDB persistence + BroadcastChannel.

## Hypotheses (not verified by execution)
- Performance characteristics (e.g. the "~10% churn" claim) come from a source comment, not from a measurement made here.
- Rendering is DOM/HTML-based for shapes (tldraw uses React DOM shapes, not canvas) — inferred from component files, not executed.

## Limitations
- Static only; REA parsed inert text and did not run tldraw. Relationship coverage is partial (967 files unselected).
- The tldraw license is **not** permissive for watermark-free commercial use. MOTIVE must not embed tldraw without a commercial license or watermark.

## Architectural decision for MOTIVE
Adopt the *mechanisms* independently:
- Camera = `{x, y, z}` record in the document state; `screenToPage = (screen - origin)/z - camera`.
- Canvas objects as typed records with `scope` and a `RecordsDiff`-style change set; undo stack of reversible diffs; camera and selection excluded from history.
- Spatial index (RBush, MIT) for culling and hit tests, updated per diff.
- Persistence: debounced writes to the server with local optimistic state; IndexedDB cache is a later optimization.

## Independent implementation plan
- `packages/canvas-core`: pure TS camera math, diff model, history, RBush index (own code, tested).
- `apps/web`: React DOM-rendered canvas objects positioned with a single CSS transform `translate(cx, cy) scale(z)` on the layer; pointer normalization hook; wheel = pan, ctrl+wheel = zoom about cursor.
- Persist `CanvasObject {x, y, w, h, rotation, zIndex, groupId}` rows in PostgreSQL via debounced batch PATCH.
