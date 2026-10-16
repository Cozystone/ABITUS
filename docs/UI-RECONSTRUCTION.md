# MOTIVE — UI/UX Reconstruction Report (2026-10-16)

Brand: *A life that feels like yours.* · *Follow what moves you.* · *Less scrolling. More living.* · *One archive. Multiple perspectives.*

## 1. What was wrong and what changed

| v1 problem (directive §2) | v2 change |
|---|---|
| Navigation and input controls stacked at the top; main area empty | **App shell**: 56 px top bar (logo · global search · Capture · profile), 220 px left rail (Home · My World · Discover · Studio · Settings), main fills the viewport, right panel only on selection. Content starts 56 px from the top everywhere. |
| Looked like a data-management screen | **My World** is a wall of things (masonry with natural ratios); Home opens with what you kept lately; Insights opens with a sentence, not tiles. |
| 16 kind filters always visible | One **"All kinds ▾"** menu listing only the kinds you actually have; search and sort are the only visible controls. |
| Capture = long text field + buttons | **Global Capture** (⌘K / Ctrl+K, top-bar button, phone **+**): one field, type inferred, paste/drop images, confirmation only when a catalogue match is ambiguous, explicit looking/saving/saved/failed states. |
| Archive / Canvas / Connections / Dashboard felt unrelated | **Gallery / Board / Constellation / Insights** are four views of one URL (`/w/world?view=…`), same rows, sticky view switcher; query params (q, kind, focus, canvas) survive switching. Legacy routes redirect. |
| Uniform cards, weak media density | **Typed media cards**: images at native ratio with blur-up, film posters 2:3, records square with a ♪ mark, quotes typographic in serif italic with the author as caption, experiences as dated text cards, places/objects with a tinted field. |
| Empty screens explained nothing | **Sample world** (8 mixed sample cards, flagged, not in the DB, dismissible) + first-capture CTA + a four-step "day in MOTIVE" on Home. |
| Static, admin-like, serif everywhere | Inter / Pretendard UI type on a Swiss scale; serif only inside quotes and notes; card lift, panel slide-in, view fade, skeletons; all off under `prefers-reduced-motion`. |
| Weak brand–visual link | Landing, auth and Home carry the four brand lines; the point colour appears only on active/save/accent states. |

## 2. Design system
`docs/DESIGN-SYSTEM.md` — tokens in `web/src/app/globals.css` (`@layer components` so utilities can override), fonts in `web/src/app/layout.tsx` (Inter via `next/font`, Pretendard Variable OFL self-hosted, Newsreader for editorial accents).

## 3. REA-verified mechanisms used
- Masonry: Pinterest search grid (`ev_03c9bb2a…`) — JS-positioned items with transforms, constant column width, heights known before paint, 236/474/736 ladder → `web/src/components/gallery/Masonry.tsx`.
- Blur-up and CDN resizing: Cosmos (`ev_316038e3…`) → `reveal` class + existing thumb/display variants.
- Share target: Squoosh manifest (`ev_9d797db4…`) → PWA manifest + `/capture/share`.
- Canvas, store, history, spatial index: tldraw / Excalidraw (Phase 1) → `canvas-core` reused unchanged inside the Board view.
- Graph layers and layout: Cytoscape / Sigma (Phase 1) → Constellation with focus-first scope, concentric layout above 200 nodes.
- Not observed: VSCO (Cloudflare block), mymind (login only), Obsidian/Logseq/Figma/Miro (no local installs). Stated, not claimed.

## 4. Pages and components
New: `components/shell/{AppShell,ShellContext,DetailPanel}`, `components/capture/CaptureModal`, `components/gallery/{Masonry,MediaCard,Gallery}`, `components/world/{WorldHeader,views,InsightsView,RecentStrip}`, `components/home/{HomeHero,OpenPanelCard}`, `app/w/{home,world,studio,settings}`, `app/api/board/add`, `app/api/export`, `lib/samples.ts`. Reworked: `GraphView` (layers legend, focus-first, expand), `MobileNav` (Home · World · + · Discover · Studio), landing, auth form, entity page, discover and mobile capture typography. Legacy pages now redirect.

## 5. View status
| View | Status | Notes |
|---|---|---|
| Gallery | **works** | masonry, typed cards, search, sort, kind menu, multi-select → board, detail panel, samples |
| Board | **works** | existing canvas inside the shell; `?canvas=` picks a board; add-to-board from gallery/panel |
| Constellation | **works** | three layers, legend, evidence/accept/reject, hubs-first for > 60 nodes, expand around a fact, concentric layout > 200 nodes |
| Insights | **works** | sentence summary, change-over-time, lately strip, interpretations with feedback, lived, threads |
| Home | **works** | recently kept, worth another look (daily pick), new connections, continue, 4-step primer when empty |
| Discover | **works** (restyled, logic unchanged) | three modes, reasons and evidence, save / tried / dismiss |
| Studio | **honest** | research board + JSON export work; six tools listed as planned with no fake buttons |
| Capture | **works** | modal + phone screen + share target |

## 6. Responsive
Tested at 1440 / 1024 / 768 / 390 (`e2e/ui.spec.ts` GATE G): rail at ≥ 768 (icon-only below 1024), bottom tab bar below 768, no horizontal overflow on Home, Gallery, Insights, Discover, Studio and the phone capture screen. Board and Constellation render at phone size as exploration modes (pan/zoom), not as scaled desktops.

## 7. Verification
- `e2e/ui.spec.ts` gates A–G: 10/10.
- Gate H regression (same run, after the final font fix): unit 23/23; `gates.spec` 6/6; `gate4-llm.spec` 3/3; `mobile-capture.spec` 4/4.
- Screenshots: `docs/screenshots/` — 1440 and 390 px captures of home, gallery, gallery with the detail panel open, board, constellation, insights, discover, studio, capture modal, landing, and the phone capture screen (21 files, `scripts/screenshots.ts`).
- Typography check in the browser: body computes to Inter, quote/note text to Newsreader (the serif stack is defined on `:root` as a plain variable because the `@theme inline` block is not readable at runtime).
- Interpretation model: no hosted key in this environment, so Insights were re-run on the best local model (llama3.1 8B via Ollama); see `docs/GATE4-LLM-EVAL.md`. This is the model the user chose for now.

## 8. Cover cache (added after the reconstruction)
Remote covers (Cover Art Archive, Wikimedia Commons `Special:FilePath`, TMDB posters, a page's own `og:image`) are fetched once on the server after the save response (`after()` from `next/server`), converted to the same thumb/display webp variants as uploads, stored through the storage adapter (fs locally, private Blob in production) and served from `/api/files`, with the original URL kept in `attributes.coverSource`. Policy: https only, no private/loopback hosts (also after redirects), 8 s timeout, 8 MB cap; any failure leaves the entity unchanged and records `coverCacheError`. Backfill: `POST /api/covers` (`?retry=1`) or Settings → "Cache covers now", four fetches at a time. Tests: `src/lib/media/cover-cache.test.ts` (policy, redirect, non-image, size cap, timeout, private host) and `e2e/ui.spec.ts` GATE B (a saved track's cover becomes a local webp and the card uses it).

## 9. Deployment
Production: https://motive-blue.vercel.app (Vercel, Neon Postgres, private Blob, `MOTIVE_AI_PROVIDER=none`). Deployed 2026-10-16; the first build reused a stale CSS chunk from Vercel's build cache (v1 tokens, board collapsed), fixed with `vercel deploy --prod --force`; `e2e/prod-smoke.spec.ts` passes against the live site.

## 10. Known gaps
- Short quotes in the fixed-height "Lately" strip leave empty space under the text (masonry cards size to content; the strip does not).
- Collections (named sets inside the gallery) are not yet a UI; the data model has them.
- Board frames exist as "sections"; rotation applies to all objects, not only media where it suits.
- Dark theme tokens exist but no toggle; follows the OS.
- Korean UI strings are not localised yet (fonts are ready).
- Interpretations still come from an 8B local model; wording quality is below what the design implies. The UI labels the model and the evidence, so nothing is overstated, but the "Insights" view earns its name only with a stronger model.
- Covers are cached server-side after each save (`web/src/lib/media/cover-cache.ts`); when the provider refuses or times out, the card keeps the remote URL and the tinted fallback, and Settings → "Cache covers now" retries.
