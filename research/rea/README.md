# MOTIVE — REA Research Index (Phase 1)

Three reference groups were analyzed with REA on real shipped artifacts or live public pages. Each file follows the REA Evidence Contract (Target, version, mechanism, method, actual invocation, evidence files, observed behavior, confirmed findings, hypotheses, limitations, decision, implementation plan).

| Group | Target | Status | Doc |
|---|---|---|---|
| A Infinite Canvas | tldraw 5.5.2 (`@tldraw/editor`, `@tldraw/store`) | VERIFIED (static) | [tldraw/canvas-camera-store-persistence.md](tldraw/canvas-camera-store-persistence.md) |
| A Infinite Canvas | Excalidraw 0.18.1 + excalidraw.com | VERIFIED (static + runtime) | [excalidraw/scene-model-and-rendering.md](excalidraw/scene-model-and-rendering.md) |
| B Visual Archive | Are.na web + REST v2 | VERIFIED (runtime, passive) | [arena/block-model-and-api-shape.md](arena/block-model-and-api-shape.md) |
| C Knowledge Graph | Cytoscape.js 3.34.4 | VERIFIED (static) | [cytoscape/viewport-and-renderer.md](cytoscape/viewport-and-renderer.md) |
| C Knowledge Graph | Sigma.js 4.0.3 | VERIFIED (static) | [sigma/camera-and-webgl.md](sigma/camera-and-webgl.md) |
| A/B/C | Figma, Miro, Fabrie, Pinterest, Cosmos, mymind, Eagle, Obsidian, Logseq, TheBrain, Neo4j Bloom | NOT ANALYZED | see `_phase0/README.md` — no licensed local install; proprietary bundles not targeted |
| D Visual Recognition | SAM / Grounding DINO / CLIP | DEFERRED | post-MVP (Scene Capture); no REA run claimed |
| E Multimedia Organization | Picard / Jellyfin / Immich | DEFERRED | post-MVP; no REA run claimed |

Phase 0 verification and the complete invocation table: [_phase0/README.md](_phase0/README.md).

## Cross-target synthesis → MOTIVE architecture

| Mechanism | tldraw | Excalidraw | Are.na | Cytoscape | Sigma | MOTIVE decision |
|---|---|---|---|---|---|---|
| Camera | `{x,y,z}` record, `(s-o)/z - c` | viewport↔scene helpers | n/a | `{zoom, pan}` clamped | `{x,y,angle,ratio}` | `{x,y,z}` in document state, history-ignored, cursor-anchored zoom |
| Object model | typed records w/ scope + diffs | flat array, soft delete, groupIds, frameId | block envelope + connection | nodes/edges `data`+`position` | graphology | `CanvasObject` (placement) ≠ `CulturalEntity` (thing) ≠ `Source` (provenance) |
| Undo | reversible RecordsDiff, user-source only | (not inspected) | n/a | n/a | n/a | reversible diffs; camera/selection excluded |
| Hit test / culling | RBush R-tree | bounds helpers | virtualized grid | layered canvases | colour picking | RBush (MIT) over object bounds |
| Persistence | IndexedDB, 350 ms throttle, BroadcastChannel | localStorage | server (GraphQL/REST) | n/a | n/a | server-first (PostgreSQL) with debounced batch writes |
| Media | asset blobs → object URLs | files in localStorage | named variants from JSON edit spec | texture cache | atlas | originals in object storage + named variants at upload |
| Graph view | n/a | n/a | n/a | compound nodes, cose layout | WebGL, label grid | Cytoscape.js for MVP; Sigma upgrade path |

Legal note: tldraw's license requires a watermark or commercial license; MOTIVE does **not** embed tldraw. Excalidraw, Cytoscape, Sigma, RBush are MIT and may be used as libraries where chosen; only Cytoscape and RBush are actually depended on.
