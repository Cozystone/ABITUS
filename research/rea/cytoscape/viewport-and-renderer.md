# REA Evidence — Cytoscape.js (Group C: Knowledge Graph)

- **Target**: `cytoscape` 3.34.4 (npm shipped artifact, MIT)
- **Target version**: 3.34.4
- **Mechanisms**: viewport (zoom/pan) model, element model, layered canvas renderer, pointer/drag handling, layouts.
- **Analysis method**: REA `analyze_javascript_application` on the shipped ESM bundle, then reading the shipped `src/` tree that REA inventoried (the package ships source).
- **Actual REA tool invocation**: `analyze_javascript_application {input_path: ".../cytoscape-3.34.4/package", detail:"summary", source_paths:[package.json, dist/cytoscape.esm.mjs]}` → parent `ev_23447ea76f7fba1dae366bc017e3a9c508a7f3f8c07f0ceaf3c70359d969cbb5` (163,548 AST nodes; call-flow 2,692 and closure 5,287 relations retained; artifact sha256 `eae2a979…ec36`)
- **Evidence files**: `_phase0/evidence-bundle.json`; target at `research/targets/cytoscape-3.34.4/`.

## Observed behavior
- **Viewport** (`src/core/viewport.mjs`): state is `{zoom, pan:{x,y}}` with `minZoom/maxZoom` clamping (lines 365–366), `fit(elements, padding)` computes `zoom = min((w-2p)/bb.w, (h-2p)/bb.h)` then clamps (277–281), `zoomRange`, `center`, `reset` to `{pan:0,0, zoom:1}`, `extent()` for the visible model-space box. Same two-number camera as tldraw but zoom-then-pan ordering differs (rendered = model·zoom + pan).
- **Element model**: a `collection` of elements whose `_private` holds `data` (user data incl. `id`, `source`, `target`, `parent`), `position`, `group` (`nodes|edges`), `classes`, `selected/selectable/locked/grabbable`, `scratch`. Compound nodes via `parent`. Styles are resolved from a stylesheet with selectors (`src/selector`, `src/style`).
- **Renderer** (`src/extensions/renderer/canvas/index.mjs`): **3 stacked canvases** — `SELECT_BOX (0)`, `DRAG (1)`, `NODE (2)` — each with its own `canvasNeedsRedraw` flag and z-index, plus 3 buffer canvases for texture caches (`ele-texture-cache`, `layered-texture-cache`). Elements being dragged are promoted to the DRAG layer so the static NODE layer does not repaint. A WebGL path (`canvas/webgl/*`, SDF shaders, atlas) exists for large graphs.
- **Input** (`renderer/base/load-listeners.mjs`): single `mousedown/mousemove` binding on the container; `dragData.possibleDragElements` collects grabbed + selected + compound children; box selection when multi-select key is down or panning disabled; `didDrag` distinguishes click from drag.
- **Layouts** shipped: breadthfirst, circle, concentric, cose (force-directed), grid, preset, random, null.

## Confirmed findings
1. Layered canvases with dirty flags; dragged elements moved to a separate layer.
2. Graph model = nodes/edges collections with `data` + `position` + compound `parent`.
3. Viewport fit/clamp math.

## Hypotheses
- Performance beyond ~5k elements requires the WebGL renderer; not measured here.

## Limitations
- Static only; no layout quality or performance measured. 179 inventoried files unparsed by REA (source tree read manually).

## Architectural decision for MOTIVE
- Use **Cytoscape.js** (MIT) for the Connection View in the MVP: compound nodes map to groups/collections, stylesheet selectors map to entity kinds, `cose` for organic layout with user-pinned positions stored as `preset` positions.
- Keep MOTIVE's graph data (`EntityRelation`) as the single source; Cytoscape receives a projection, never owns the data.
