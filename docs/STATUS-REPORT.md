# MOTIVE — Status Report (PART 15 format) · 2026-10-16

## CURRENT STATUS
**GREEN** for the MVP core (capture, canvas, ontology, rule-based insight, provider-backed discovery, persistence, tests).
**YELLOW** for LLM-quality taste interpretation (implemented, not exercisable here: no Anthropic key and no running Ollama on this machine) and for user validation (Gate 6 not started).
No RED items.

## COMPLETED
- Phase 0: REA environment verified (doctor log, MCP session inventory, exported evidence bundle).
- Phase 1: REA mechanism research on five real targets across three groups — tldraw (`@tldraw/editor`, `@tldraw/store`), Excalidraw (package + live site), Are.na (live site + public REST v2), Cytoscape.js, Sigma.js. Evidence contract documents in `research/rea/`.
- Phase 2: architecture decision record (`docs/ARCHITECTURE.md`): Next.js + Drizzle + PostgreSQL/pgvector (embedded PGlite for zero-infra dev), own canvas core, Cytoscape for the graph view, replaceable AI/provider/storage adapters, three-layer graph in relational tables.
- Phase 3 spikes folded into tested modules: `canvas-core` (camera math, reversible diffs + history, R-tree index) and `ontology/rules` (world-path and shared-attribute candidate extraction).
- Phase 4 MVP: accounts, workspace, universal capture (URL/OpenGraph+oEmbed, image upload with sharp variants, quotes/notes, MusicBrainz, Wikidata, optional TMDB), archive, infinite canvas (pan/zoom/select/drag/resize/group/connect/notes/sections/undo-redo/culling/debounced persistence/arrangement proposals), connections view (three layers, evidence panel, accept/reject, candidate proposal and clearing), interpretations with evidence/counterexamples/confidence/provider and four-way feedback, discovery in three modes with provenance, experiences, privacy per item, delete.
- Phase 5 QA: 23 unit tests, 6 Playwright gate tests (G0–G5) passing; manual browser verification of every view including reload persistence and image upload.

## REA EVIDENCE
- Invocation table and evidence IDs: `research/rea/_phase0/README.md`.
- Per-target documents: `research/rea/tldraw/canvas-camera-store-persistence.md`, `research/rea/excalidraw/scene-model-and-rendering.md`, `research/rea/arena/block-model-and-api-shape.md`, `research/rea/cytoscape/viewport-and-renderer.md`, `research/rea/sigma/camera-and-webgl.md`.
- Raw captures: `research/rea/*/evidence/*.json` (git-ignored), exported bundle `research/rea/_phase0/evidence-bundle.json` (16 records, 309 MB, git-ignored).
- Not analyzed (stated, not claimed): Figma, Miro, Fabrie, Pinterest, Cosmos, mymind, Eagle, Obsidian, Logseq, TheBrain, Neo4j Bloom (no licensed local installs; proprietary bundles not targeted). Groups D and E deferred to post-MVP.

## VERIFIED (by executed tests or direct observation)
- Camera transform invertibility, cursor-anchored zoom, clamping, fit; diff reverse/squash/undo; spatial index incremental updates and 10k-object query (unit tests).
- 100-object canvas placement, real drag, reload with exact position and camera restore (G1).
- Quote/music/film/URL capture through live providers with provenance and world facts (G2); image upload with sha256, variants, dominant colour and authenticated serving (manual, logged in this session).
- Five entity kinds, user-declared and rule-derived relations with evidence, 2-hop recursive traversal (G3).
- Hypotheses always cite entity ids; feedback persists and emits taste signals; discovery items carry reason, evidence and provider (G4). Live adjacent discovery returned *2046* and *A City of Sadness* from the Wong Kar-wai / Tony Leung hubs.
- Full first-session loop through the real UI (G5).

## UNVERIFIED
- LLM interpretation quality (Anthropic/Ollama paths are implemented with id-citation validation and uncited-claim dropping, but have not been run here).
- Embedding-based similarity (pgvector column and Ollama embedding provider exist; no embeddings were generated).
- Performance beyond ~100 objects on the canvas and beyond a few hundred nodes in the graph view (culling and R-tree are in place; not load-tested).
- Behaviour on PostgreSQL proper (all runs used embedded PGlite; the migration SQL and `CREATE EXTENSION vector` path are shared but untested against a server).
- Cross-domain and serendipity discovery quality (they return provider-backed items with evidence, but relevance is thin until archives have richer attributes).

## RISKS
- **Technical**: Wikidata text search is noisy for short titles; mitigated by kind hints and SPARQL adjacency, not eliminated. Next.js 16 cache components were disabled; revisit when adding public pages.
- **Business**: Without an LLM provider the product's "interpretation" layer is rule-based and modest; the differentiating value (cross-domain, evidence-backed interpretation that improves with feedback) needs real-user sessions (Gate 6) to be judged.
- **Legal**: tldraw's license prevents watermark-free embedding — it is not a dependency. MusicBrainz/Wikidata/TMDB terms (UA, rate limits, attribution) are honoured in code; TMDB attribution must be shown in the UI when enabled. Remote cover images are hot-linked with their source retained, not re-hosted.
- **Privacy**: archives are private by default; per-item AI exclusion exists; no third-party analytics; uploads are workspace-scoped and auth-gated.

## DECISION
**CONTINUE.** The core loop (CAPTURE → CONTEXT → CONNECT → DISCOVER → REFLECT) works on real data with evidence at every step. EXPRESS and LIVE remain post-MVP as designed.

## NEXT STEPS
1. Configure an LLM provider (Anthropic key or local Ollama with `llama3.1` + `nomic-embed-text`) and run Gate 4 for interpretation quality; add embedding generation on save and vector-similarity candidates.
2. Run against PostgreSQL + pgvector (Docker `pgvector/pgvector:pg17`) and keep both drivers in CI.
3. Gate 6: five to eight real users through the G5 loop with the four validation questions; record experiences and feedback counts.
4. Add image upload to the Playwright suite; add a 1,000-object canvas performance test.
5. Post-MVP groups: Scene Capture (SAM / Grounding DINO / CLIP licensing check first), browser extension, account sync, Taste Portrait.
