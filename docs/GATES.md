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
| G6 User validation | Real users answer: new/useful? better than search/chat? reason to return? willingness to pay? | Not run — requires people, not code | **YELLOW (not started)** |

## Reproduce

```bash
cd web && pnpm install && pnpm dev --port 3131
```

```bash
cd web && pnpm test && pnpm test:e2e
```

Last run: unit 23/23, gates 6/6 (25 s), Gate 4 LLM spec 3/3 with local Ollama (skips its two LLM cases when no provider is configured). Provider-backed cases need network; set `MOTIVE_OFFLINE=1` to skip them.

Production: https://motive-blue.vercel.app (Vercel, Neon Postgres + pgvector, private Vercel Blob; AI provider `none` → rules + embeddings only until a hosted LLM key is added).
