# REA Evidence — Visual discovery surfaces (Reference A: Pinterest, Cosmos; VSCO blocked; Are.na reused)

- **Targets and versions** (public pages, 2026-10-16, REA-owned headless Chrome 155, 1440×900, logged out):
  - Pinterest search grid `https://www.pinterest.com/search/pins/?q=brutalist+architecture` → `ev_03c9bb2aced473988cb1a1df1d48ae43ddcc7122b47dad43b82d2b74820de66e` (DOM 1.26 MB)
  - Pinterest home (logged-out) `https://www.pinterest.com/` → `ev_ffd7b8899b08f6169d6d2e875718204578ddb1f73194958031227e163f35dd24` (login wall with board cards only)
  - Cosmos landing `https://www.cosmos.so/` → `ev_316038e3dfcccdd51013272676eea86d6f7862c10742a7431368df80816bcd65` (DOM 463 KB)
  - VSCO `https://vsco.co/vsco/gallery` → `ev_9231c9245efa33202fbe7f5b032e80524d2645a44eb026a366d4d09230b28087`: **Cloudflare 403 "you have been blocked"** — not observed, no bypass attempted.
  - mymind: no public content without an account — not observed.
  - Are.na explore grid: reused from Phase 1 (`research/rea/arena/`, react-virtuoso grid cells with drag-and-drop attributes).
- **Mechanisms**: masonry layout, media card composition, image sizing ladder, lazy loading / placeholders, hover affordances, gating.
- **Method**: `capture_browser_scenario` with DOM capture, analysed offline with a script (`evidence/` holds the raw captures, git-ignored). Observations are from markup and inline styles; no scripts were executed or extracted.

## Observed: Pinterest search grid
- **Masonry is JS-positioned, not CSS columns**: each pin wrapper has `style="top:0; left:0; transform: translateX(<col px>) translateY(<y px>); width: 267.2px; height: <px>"` (17 such items in the first screen). Constant column width 267.2 px with a 24 px gutter (next column at 291.2 px) → 5 columns at 1440 px; the container reserves height and items are absolutely placed by a shortest-column algorithm. Rows read left-to-right by placement order (unlike CSS columns, which read top-to-bottom).
- **Image ladder**: `srcset` with `236x`, `474x`, `736x` renditions (30/15/15 occurrences) plus a `60x60` low-quality placeholder loaded first (`img_G scaledImg_G`, `object-fit: cover`). Heights are known up-front (server-provided aspect), so the layout never reflows after image load.
- **Semantics**: `role="listitem"` and `data-grid-item="true"` per pin (15 real pins); `data-test-id="gated-pin-rep"` beyond the first screen — the grid is **gated by a login wall** after ~15 pins.
- **Controls**: top "one-bar" of 27 refinement pills; overlay buttons are not in the DOM until hover (not observable statically).

## Observed: Cosmos landing
- Next.js `<Image>` (`data-nimg`) with explicit `width/height`, CDN transforms `cdn.cosmos.so/<id>?format=webp&w=400` (on-demand resize, same pattern as Are.na).
- Grid uses `grid-template` (8) and `aspect-ratio` (7) rather than JS masonry on the landing page; 109 images `loading="lazy"`, 5 videos.
- Image reveal classes: `transition-[filter,scale] duration-700 ease-in-out motion-reduce:transition-none scale-100 blur-none` → **blur-up reveal with `prefers-reduced-motion` respected**.

## Confirmed findings
1. Production masonry at scale = absolute positioning with transforms and known item heights; column width constant, computed from container width.
2. Three-step image ladder + tiny placeholder; `object-fit: cover`; heights fixed before load.
3. Blur-up reveal gated by reduced-motion; CDN-side resizing by query string.
4. List semantics (`role=listitem`) retained for accessibility.

## Hypotheses (not verified)
- Pinterest virtualises off-screen pins (only ~30 img tags present in a 1.26 MB DOM suggests windowing).
- Hover overlays are mounted on pointer enter.

## Limitations
- Logged-out views only; VSCO and mymind unobserved; no runtime interaction captured.

## Architectural decision for MOTIVE (independent implementation)
- Gallery = own JS masonry: measure container → column count from a 240–300 px target width → place each card in the shortest column using a known aspect (images: stored width/height; music/film: fixed ratios; text: estimated from length) → absolute `transform` placement, container height set; `ResizeObserver` re-layout; `role="list"/"listitem"`.
- Cards get `width`/`height` attributes and `object-fit: cover`; blur-up reveal with `motion-reduce` guard; our existing `thumb`/`display` variants serve as the ladder (`thumb` 400 → `display` 1200).
- No login gating; no infinite feed — paging with an explicit "more" and a stable end.
