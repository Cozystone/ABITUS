# MOTIVE — Feasibility Gates (PART 9)

Each gate has a pass criterion and a reproducible test. "Test" refers to `web/e2e/gates.spec.ts` (Playwright, run with `pnpm test:e2e` against `pnpm dev --port 3131`) unless noted. Status as of 2026-10-16.

| Gate | Pass criterion | Test | Status |
|---|---|---|---|
| G0 Environment | REA MCP + CLI verified with logs; dev tools present; `/api/status` reports db driver, providers and AI mode truthfully | `research/rea/_phase0/README.md`; GATE 0 test | **GREEN** |
| G1 Canvas | 100 mixed objects placed on a canvas, one moved by a real drag, page reloaded, all positions and camera restored exactly | GATE 1 test (100 objects, drag, reload, exact equality) + unit tests for camera/diff/index | **GREEN** |
| G2 Universal Capture | Quote, music (MusicBrainz), film (Wikidata), URL (OpenGraph) and image upload all land in `cultural_entity` with a `source` and kind-specific attributes | GATE 2 test (quote/music/film/url, world facts with provenance); image upload test in `e2e/gate4-llm.spec.ts` (variants, sha256, dominant colour, authenticated serving, 401 for strangers) | **GREEN** |
| G3 Ontology | ≥5 entity kinds; relations carry layer, source kind, provider and evidence; traversal across ≥2 hops | GATE 3 test (film/music/place/object/person, user relation, rule candidates, recursive CTE neighbourhood) | **GREEN** |
| G4 Discovery | Cross-domain connections with displayed evidence; no bare generated prose counts as success | GATE 4 test: every hypothesis cites entity ids; feedback persists; discovery items carry reason + evidence + provider. Live check: adjacent mode returned *2046* and *A City of Sadness* from Wong Kar-wai / Tony Leung hubs via Wikidata SPARQL. LLM path exercised with llama3.1 8B + nomic-embed-text: `docs/GATE4-LLM-EVAL.md`, `e2e/gate4-llm.spec.ts` | **GREEN for rules, provider graph, embeddings and the LLM pipeline (citation + deterministic grounding)**; **RED for llama3.1 8B as the interpretation model** (half of its evidence notes are ungrounded); re-run with Claude Sonnet before Gate 6 |
| G5 End-to-end | New user: save → arrange → explore relations → discover → respond to interpretation → revisit | GATE 5 test drives the real UI through all six steps | **GREEN** |
| G5b Production e2e | Register → Blob upload → webp served → canvas drag/zoom → reload restore → delete on the live site | `e2e/prod-smoke.spec.ts` against https://motive-blue.vercel.app (one throwaway account per run) | **GREEN** (6.3 s; register 1.1 s, upload 0.54 s, canvas load 0.57 s) |
| G5c Mobile capture | Camera/library/link/note in ≤ 3 actions; OS share sheet delivers images, links and text; anonymous shares resume after login | `e2e/mobile-capture.spec.ts` (Pixel 7 emulation) 4/4; real-device share sheet not yet tried | **GREEN (emulated)**, YELLOW on real devices |
| UI-A App shell | Top bar, rail, four destinations, legacy redirects, ⌘K capture | `e2e/ui.spec.ts` GATE A | **GREEN** |
| UI-B Gallery | Mixed kinds as typed cards in a masonry; search, filter, detail panel | GATE B | **GREEN** |
| UI-C Board | Canvas inside My World; drag, undo, persistence across reload | GATE C | **GREEN** |
| UI-D Constellation | Real relations, three layers distinguishable, evidence on click | GATE D | **GREEN** |
| UI-E Insights | Built from the user's rows, model labelled, no fake scores | GATE E | **GREEN** |
| UI-F Capture | Modal saves, failure shown, gallery reflects, survives re-login | GATE F | **GREEN** |
| UI-G Responsive | 1440 / 1024 / 768 / 390: shell adapts, no overflow | GATE G (4 sizes) | **GREEN** |
| UI-I Cover cache | Remote covers copied into local storage after save; card uses the local webp; policy (https, no private hosts, timeout, size cap) unit-tested | `src/lib/media/cover-cache.test.ts` (7); `e2e/ui.spec.ts` GATE B cover assertion | **GREEN** |
| IMPORT-1 Export-file import | Bookmarks HTML, Letterboxd CSV/ZIP, Spotify data JSON/ZIP, plain list → entities with `import:<source>` provenance; re-import creates 0; enrichment identifies a real album via MusicBrainz and caches its cover | `src/lib/import/parsers.test.ts` (10); `e2e/import.spec.ts` (2) | **GREEN** |
| UI-H Regression | Vitest + original Playwright suites still pass after the rebuild | unit 23/23; gates, Gate 4, mobile suites (see STATUS-REPORT rev. 4) | **GREEN** |
| G6 User validation | Real users answer: new/useful? better than search/chat? reason to return? willingness to pay? | Not run — requires people, not code | **YELLOW (not started)** |

## Reproduce

```bash
cd web && pnpm install && pnpm dev --port 3131
```

```bash
cd web && pnpm test && pnpm test:e2e
```

Last run: unit 23/23, gates 6/6 (25 s), Gate 4 LLM spec 3/3 with local Ollama (skips its two LLM cases when no provider is configured). All local runs use embedded PGlite (an earlier report that gates ran on Neon was wrong: the status endpoint re-read the env after a reload while the connection holder was still PGlite). PostgreSQL mode is verified by `e2e/prod-smoke.spec.ts` against production. Provider-backed cases need network; set `MOTIVE_OFFLINE=1` to skip them.

Production: https://motive-blue.vercel.app (Vercel, Neon Postgres + pgvector, private Vercel Blob; AI provider `none` → rules + embeddings only until a hosted LLM key is added).
