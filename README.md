> **Name:** the product is now **ABITUS** (renamed from MOTIVE on 2026-11-14). Code identifiers, env variables and the deployment domain still use `motive`.

# MOTIVE — Follow what moves you.

A Personal Taste Operating System. *A life that feels like yours.* Capture anything you are drawn to, understand its cultural context, connect it to what you already keep, discover new territory with evidence, and turn taste into real choices. *Less scrolling. More living.*

> Taste is not merely what you like. It is how you choose to live.

## Korean first, English one toggle away
The UI defaults to Korean (cookie `motive.locale`, toggle in the top bar or Settings); copy lives in `web/src/lib/i18n.ts`. Design system v3 (warm white / near black / vermilion, Inter + Pretendard, editorial masonry, image nodes in the constellation) is documented in `docs/DESIGN-SYSTEM.md`.

## Import
`/w/import` takes browser bookmarks (HTML), Letterboxd exports (CSV/ZIP), Spotify data packages (JSON/ZIP) and plain lists; items keep `import:<source>` provenance and are identified in batches through MusicBrainz / Wikidata / TMDB / OpenGraph. See `docs/VISION-ALIGNMENT.md` for why OAuth imports are not offered yet.

## Repository layout

| Path | What |
|---|---|
| `web/` | The MVP web application (Next.js 16, TypeScript, Drizzle, PostgreSQL/pgvector or embedded PGlite) |
| `docs/ARCHITECTURE.md` | Phase 2 architecture decision record and core data model |
| `docs/GATES.md` | Feasibility gates G0–G6, pass criteria and current status |
| `docs/STATUS-REPORT.md` | Latest status report in the PART 15 format |
| `docs/GATE4-LLM-EVAL.md` | Gate 4 evaluation of the LLM interpretation path with llama3.1 + nomic-embed-text |
| `docs/PERFORMANCE.md` | Canvas 100/500/1,000 and graph 100/500 measurements |
| `docs/MOBILE-CAPTURE.md` | Mobile capture design, flows and verification |
| `docs/UX-REVIEW.md` | UX review: what read as a SaaS dashboard and what changed |
| `docs/DESIGN-SYSTEM.md` | Design system v2: type, colour, layout, motion, information architecture |
| `docs/UI-RECONSTRUCTION.md` | UI/UX reconstruction report with screenshots in `docs/screenshots/` |
| `research/rea/` | REA (Reverse Engineer Anything) evidence: one document per target/mechanism, Phase 0 verification, exported evidence bundle (git-ignored, 309 MB) |
| `research/targets/` | Shipped npm artifacts analyzed by REA (git-ignored; reproduce with `npm pack`) |

## Live

Production: https://motive-blue.vercel.app (Vercel · Neon Postgres + pgvector · private Vercel Blob · rules + embeddings mode until a hosted LLM key is set).

## Run it

Requirements: Node 22+, pnpm 10+. No database server is needed: without `DATABASE_URL` the app runs on embedded PGlite (WASM Postgres with pgvector) stored under `web/data/pglite`.

```bash
cd web && pnpm install
```

```bash
cd web && pnpm dev --port 3131
```

Open http://localhost:3131, create an archive (email + password; sessions are server-side cookies), and use the capture bar.

Optional environment (`web/.env.example`):

- `DATABASE_URL` — PostgreSQL with pgvector (the app runs `CREATE EXTENSION IF NOT EXISTS vector` and migrations from `web/drizzle`).
- `ANTHROPIC_API_KEY` or a local Ollama (`OLLAMA_URL`, `OLLAMA_MODEL=llama3.1`, `OLLAMA_EMBED_MODEL=nomic-embed-text`) — enables LLM interpretations and embeddings. Without either, MOTIVE runs in **rules-only** mode and says so in the UI; no AI output is faked. Every LLM evidence note must quote a verbatim data fragment that the server verifies, or be marked "(general knowledge)" at a confidence penalty. Findings with llama3.1 8B: `docs/GATE4-LLM-EVAL.md`.
- Windows note: if `~/.ollama/models` is a junction, start Ollama with `OLLAMA_MODELS` pointing at the real directory (Ollama 0.40 cannot read manifests through junctions).
- `TMDB_API_KEY` — richer film metadata; Wikidata is used otherwise.

## Verify it

```bash
cd web && pnpm test
```

```bash
cd web && pnpm test:e2e
```

Unit tests cover canvas-core math (camera, reversible diffs/undo, R-tree index), input classification and the rule-based ontology matcher. The Playwright suite executes the feasibility gates against a running dev server (set `MOTIVE_OFFLINE=1` to skip provider-backed cases).

## Information architecture (v2)

`/w/home` · `/w/world?view=gallery|board|constellation|insights` (one archive, four views) · `/w/discover` · `/w/studio` · global Capture (⌘K) · `/m/capture` on phones. Legacy `/w/archive`, `/w/canvas`, `/w/graph`, `/w/dashboard` redirect.

## What exists today (MVP core)

1. Accounts and a private workspace per user.
2. Universal capture: URL (OpenGraph/oEmbed), image upload (sharp variants, sha256, dominant colour), quotes/notes, music/albums/artists (MusicBrainz + Cover Art Archive), films/people/places/objects/artworks (Wikidata; TMDB optional). Every save keeps a `Source` with provenance.
3. Archive grid with search and kind filters.
4. Infinite canvas: own implementation informed by REA analysis of tldraw/Excalidraw — cursor-anchored zoom, pan, marquee and shift selection, drag with snapping, resize, notes, sections, groups/ungroup, connectors, undo/redo of squashed diffs, R-tree culling, debounced batch persistence (350 ms) with flush on unload, "suggest arrangement" that never overwrites placement until applied.
5. Three-layer ontology (`world` / `personal` / `interpretation`) with predicate vocabulary, provider-sourced world facts, personal links from canvas placement, and rule-derived interpretation candidates with explicit evidence; recursive SQL traversal; Cytoscape.js connection view with accept/reject.
6. Taste insights with evidence, counterexamples, confidence, provider/model labelling and four-way feedback that flows back into taste signals.
7. Discovery in three modes (adjacent via Wikidata SPARQL / MusicBrainz browse, cross-domain bridges, serendipity) with reasons, evidence and provenance; save / tried / dismiss.
8. Experiences log, privacy per item (exclude from AI), delete, data stays local.
9. Mobile capture: installable PWA with an OS share target (`/capture/share`), a four-tile capture screen (`/m/capture`: camera, photos, link, note) and a bottom tab bar on phones. See `docs/MOBILE-CAPTURE.md`.
10. Reflect (formerly Dashboard): an editorial page about what you keep, with interpretations and lived experiences; the archive is a masonry wall of things (`docs/UX-REVIEW.md`).

Post-MVP (designed for, not built): scene capture (vision), browser extension, mobile camera, Pinterest/Spotify account sync, Taste Portrait/Film generation, Life Translation, collaboration, public archives.
