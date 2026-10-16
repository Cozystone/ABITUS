# REA Evidence — Excalidraw (Group A: Infinite Canvas)

- **Target**: `@excalidraw/excalidraw` 0.18.1 (npm shipped artifact, MIT) and the public app https://excalidraw.com/
- **Target version**: 0.18.1 (package.json); live site build served from `excalidraw.nyc3.cdn.digitaloceanspaces.com` on 2026-10-16.
- **Mechanisms**: element model, layered canvas rendering, local persistence, static delivery.
- **Analysis method**: REA static analysis of the production bundle + REA controlled browser scenarios (headless Chrome 155 launched by REA) capturing network, DOM, accessibility tree and storage inventory. No scripts were injected; storage values were hashed by REA.
- **Actual REA tool invocation**:
  - `analyze_javascript_application {input_path: ".../excalidraw-excalidraw-0.18.1/package", detail:"summary", source_paths:[package.json, dist/prod/index.js, dist/prod/chunk-6U3AYISY.js, chunk-EIO257PC.js, chunk-K2UTITRG.js, chunk-SRAX5OIU.js, chunk-Z3N5DIM6.js, chunk-ZUYEQ4TG.js]}` → parent `ev_2b9f38c2c5c93cbf2978d198c49f481a7dad4ece254f56cddb6869715167f1c3` (7 files, 255,369 AST nodes, 2,408 findings; artifact sha256 `a90c5f80…735ab`)
  - `capture_browser_scenario {browser: launch chrome.exe headless, start_url: https://excalidraw.com/, actions:[wait 6000, wait_for css canvas], capture: {events:[console,network,workers]}}` → `ev_fd2d8661…b5f4` (canvas wait step failed in 20 s; network of 19 transactions retained)
  - `capture_browser_scenario {… actions:[wait 9000], capture:{at_end:[url,dom,storage,accessibility]}}` → `ev_83e1978a…01ec` (complete)
- **Evidence files**: `research/rea/excalidraw/evidence/capture-excalidraw-com.json`, `capture-excalidraw-com-dom.json`, bundle record in `_phase0/evidence-bundle.json`.

## Observed behavior

### Element model (static bundle)
Property names recurring across the production chunks (counts from grep over the files REA inventoried): `angle`, `strokeWidth`, `groupIds`, `isDeleted`, `frameId`, `boundElements`, `fillStyle`, `locked`, `opacity`, `strokeColor`, `backgroundColor`, `link`, `versionNonce`. The model is a **flat array of elements** with soft deletion (`isDeleted`), explicit grouping via `groupIds` arrays, container membership via `frameId`, and element-to-element references via `boundElements`.

### Rendering (runtime DOM, `ev_83e1978a…`)
Two stacked `<canvas>` elements inside `.excalidraw__canvas-wrapper`:
- `canvas.excalidraw__canvas.static` (1280×720) — scene content
- `canvas.excalidraw__canvas.interactive` — selection, handles, cursors
Bundle references `getContext("2d")` ×12, `requestAnimationFrame` ×10, `roughjs` ×6 (hand-drawn stroke generator). Coordinate helpers `viewportCoordsToSceneCoords` / `sceneCoordsToViewportCoords` exist by name.

### Persistence (runtime storage inventory)
localStorage keys present on first load: `excalidraw` (elements), `excalidraw-state` (app state), `excalidraw-theme`, `version-files`, `version-dataState`, `i18nextLng`. The a11y tree contains the banner text "Your drawings are saved in your browser's storage… Save your work to a file regularly." Service worker registration was blocked by the capture environment (console warning), so offline behavior was not observed.

### Delivery and third parties (network, `ev_fd2d8661…`)
Hosts: `excalidraw.com` (29 requests), `excalidraw.nyc3.cdn.digitaloceanspaces.com` (21, assets), `sentry.io` (3), `scripts/queue.simpleanalyticscdn.com` (6). No API calls on an anonymous load: the app is **fully client-side** until collaboration is started.

## Confirmed findings
1. Flat element array + soft delete + groupIds + frameId.
2. Two-layer canvas (static scene / interactive overlay) with rAF scheduling and rough.js strokes.
3. localStorage-first persistence for anonymous users (no server round-trips).

## Hypotheses
- `versionNonce` is used for conflict resolution in collaboration (consistent with the open-source repository's docs; not exercised here).

## Limitations
- Static analysis leaves 550 inventoried files unparsed (dev build, fonts, locales). Runtime capture ran with reduced motion and blocked service workers.

## Architectural decision for MOTIVE
- Keep MOTIVE's objects as a flat list with soft delete and group ids (Excalidraw) *plus* typed scopes and diffs (tldraw).
- Use **DOM-rendered objects** (images, embeds, rich text need the DOM) with a separate overlay layer for selection/handles — the two-layer separation is the transferable idea, not canvas 2D itself.
- MOTIVE is server-persisted (archive must survive browser storage loss, which Excalidraw itself warns about).
