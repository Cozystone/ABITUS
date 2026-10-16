# Performance measurements (priority 4) · 2026-10-16

Method: `web/e2e/perf.spec.ts` (Playwright, headless Chromium 156, 1400×900, local `next dev` on embedded PGlite, Windows 11, RTX 5080). Each size uses a fresh account. Pan frame times are measured with `requestAnimationFrame` deltas while synthetic wheel events pan the canvas for 1.5 s. Dev mode (no minification, HMR) — production numbers are better, not worse.

## Canvas

| objects | create (API, 1 batch) | page load → first card | pan at fit, p50 / p95 / max (rendered) | pan at 100 %, p95 (rendered) | drag 6 steps | reload → first card |
|---|---|---|---|---|---|---|
| 100 | 51 ms | 236 ms | 16.7 / 18.1 / 26 ms (100) | 18.3 ms (100) | 110 ms | 276 ms |
| 500 | 87 ms | 205 ms | 16.9 / 26.2 / 63 ms (477) | 17.7 ms (0 in view) | 262 ms | 392 ms |
| 1,000 | 166 ms | 233 ms | 24.5 / 31.7 / 83 ms (1,000) | 17.8 ms (35) | 428 ms | 506 ms |

Reading: with culling active (normal zoom) the canvas holds 60 fps at any size tested. The worst case is "zoom to fit" on 1,000 objects, where every card is in view: p50 24.5 ms (~40 fps), still interactive. Load and reload stay under ~0.5 s because the page is server-rendered once and objects are plain DOM.

Bottlenecks found:
1. **Drag re-rendered every card.** `patchMany` replaced the object map and React re-rendered all cards each pointer move; at 1,000 cards a 6-step drag took 428 ms. Fix applied: `CanvasObjectView` is memoised so only moved cards re-render (re-measure after the UI rebuild).
2. **"Reset zoom" kept the camera offset**, which after a fit could leave nothing in view. Fix applied: `0` now zooms around the viewport centre.
3. Persistence batching is fine: one POST per 350 ms window regardless of object count.

## Graph (Connections)

| nodes | edges | `/api/graph` | page → counts visible (includes cose layout) | first click → panel |
|---|---|---|---|---|
| 100 | 150 | 80 ms | 579 ms | 20 ms |
| 400 (cap) | 529 | 91 ms | 4,111 ms | 30 ms |

Reading: Cytoscape's synchronous `cose` layout dominates; at 400 nodes the page blocks for ~3.5 s. The API caps the full-graph projection at 400 entities (`listEntities limit`), so 500 nodes were not laid out.

Bottlenecks found:
1. **cose layout is O(n²) and synchronous.** Plan (matches the Constellation design): never lay out the whole workspace by default — start from a focus node or clusters and expand on demand; for >200 nodes use `cose` with `numIter` reduced or a `concentric`/`grid` pre-layout, and run layout with `animate: false` inside `requestIdleCallback`.
2. **Projection cap of 400** must become explicit paging / neighbourhood queries (the recursive CTE already exists for focus mode).

## Still unmeasured
- Memory growth over long sessions; mobile devices (only Pixel 7 *emulation* was used); production (Vercel) numbers for the canvas are from the smoke test only (load 0.57 s, reload 0.52 s with 2 objects).
