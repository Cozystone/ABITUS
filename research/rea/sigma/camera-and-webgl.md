# REA Evidence — Sigma.js (Group C: Knowledge Graph)

- **Target**: `sigma` 4.0.3 (npm shipped artifact, MIT), graph model provided by `graphology` (peer).
- **Target version**: 4.0.3
- **Mechanisms**: camera model, graph→viewport projection, WebGL program rendering, label placement.
- **Analysis method**: REA `analyze_javascript_application` on the shipped ESM bundle + grep of the bundle REA inventoried.
- **Actual REA tool invocation**: `analyze_javascript_application {input_path: ".../sigma-4.0.3/package", detail:"summary", source_paths:[package.json, dist/sigma.esm.js]}` → parent `ev_9b29cb991674e480c8cf10f73fda5be02bca354d6a27bb4718073256b1a017fc` (34,292 AST nodes; data-flow 16,257 relations; artifact sha256 `f9717af2…5eaae`)
- **Evidence files**: `_phase0/evidence-bundle.json`; target at `research/targets/sigma-4.0.3/`.

## Observed behavior
- **Camera**: state `{x, y, angle, ratio}` (defaults `angle:0, ratio:1`); zoom is a *ratio* (smaller = closer): `zoomIn → ratio / factor`, `zoomOut → ratio * factor`; bounded by `minCameraRatio/maxCameraRatio`; animated transitions interpolate `x, y, angle, ratio` (bundle lines ~251–316). Rotation is first-class.
- **Projection**: four named transforms `graphToViewport`, `viewportToGraph`, `framedGraphToViewport`, `viewportToFramedGraph`. Graph coordinates are first normalized into a unit "framed" space (auto-rescale / `autoCenter`, `itemSizesReference: positions|screen`), then the camera maps framed → viewport. This two-stage normalization is what lets Sigma render arbitrary coordinate ranges.
- **Rendering**: `getContext("webgl2")`; node and edge **programs** (`NodeProgram`, `EdgeProgram`, plus `*ToProgram` for transitions) each own a shader and typed-array buffers; a separate **picking** pass (`picking` ×155 references) renders ids to an offscreen buffer for hit testing instead of geometric tests.
- **Labels**: `LabelGrid` buckets nodes into screen-space cells (`labelGridCellSize`, `labelDensity`, `labelRenderedSizeThreshold`) and shows at most N labels per cell, prioritising larger nodes; `hideEdgesOnMove` / `hideLabelsOnMove` defer expensive work while the camera moves.
- **Layout-impacting fields**: `x, y, zIndex, type` (bundle ~2105) trigger re-indexing; other attribute changes do not.

## Confirmed findings
1. Ratio-based camera with rotation and bounded zoom.
2. Two-stage projection (graph → framed unit space → viewport).
3. WebGL programs + colour-picking hit test.
4. Grid-based label density control.

## Hypotheses
- Sigma scales to 100k+ nodes (project claim); not measured here.

## Limitations
- Static only. Graphology internals not analyzed.

## Architectural decision for MOTIVE
- MVP Connection View uses Cytoscape.js (richer compound-node + stylesheet model, simpler API). Keep Sigma as the documented upgrade path when the personal graph exceeds a few thousand nodes; the `EntityRelation` projection layer must stay renderer-agnostic so the switch is a view change only.
- Adopt label-density throttling and hide-edges-on-move as UX rules in whichever renderer is used.
