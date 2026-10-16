# MOTIVE — Status Report (PART 15 format) · 2026-10-16 (rev. 2, after Gate 4 and deployment)

## CURRENT STATUS
**GREEN** — MVP core (capture, canvas, ontology, rule-based insight, embeddings, provider-backed discovery, persistence on PostgreSQL), production deployment, test suites.
**RED (model, not pipeline)** — llama3.1 8B as the taste-interpretation model: structurally valid but roughly half of its evidence is ungrounded; under strict grounding almost nothing survives (`docs/GATE4-LLM-EVAL.md`).
**YELLOW** — user validation (Gate 6 not started); LLM path with a frontier model not yet run (no Anthropic key supplied).

## COMPLETED (since rev. 1)
- **Deployment**: https://motive-blue.vercel.app on Vercel (Next.js 16, Node 24, pnpm 12), Neon Postgres with pgvector 0.8.6 provisioned via the Vercel Marketplace, private Vercel Blob store `motive-uploads` for images, `MOTIVE_AI_PROVIDER=none` in production (rules + embeddings only). Two build failures fixed along the way (pnpm 12 `allowBuilds` policy denying sharp/unrs-resolver).
- **Storage adapter**: `web/src/lib/storage/blob.ts` (private blobs served through the workspace-gated `/api/files` route); fs adapter stays the local default.
- **Embeddings**: `web/src/lib/ai/embeddings.ts` — entity text builder, embed-on-save, `/api/embeddings` backfill, pgvector cosine similarity candidates (`semantically_similar`, provider "embeddings", model recorded in evidence, identical titles excluded).
- **LLM interpretation hardening**: tolerant JSON extraction and one retry with validation feedback; deterministic grounding pass (the judge must quote a verbatim data fragment that the code verifies; "(general knowledge)" notes allowed at a confidence penalty); prompt no longer contains example phrases (8B models parrot them).
- **Local LLM environment**: Ollama 0.40.3 with `llama3.1` and `nomic-embed-text` on an RTX 5080. The user's `~/.ollama/models` is an NTFS junction, which Ollama 0.40 cannot read manifests through; running the server with `OLLAMA_MODELS` set to the real directory (port 11435) fixed it.
- **Rules cleanup**: fact nodes and bookkeeping attributes (`instanceOf`, generic kind tags) no longer generate shared-attribute noise; stale proposals can be cleared.
- **Tests**: `e2e/gate4-llm.spec.ts` (image upload with 401 for strangers; LLM labelling/citation; embeddings evidence) — 3/3 with Ollama; `e2e/gates.spec.ts` G0–G5 6/6 now executed against Neon Postgres; unit 23/23.

## REA EVIDENCE
Unchanged: `research/rea/_phase0/README.md` and the five target documents. No new REA runs were needed for this phase (AI providers and hosting are not reverse-engineering targets).

## VERIFIED
- PostgreSQL + pgvector mode end to end (gates on Neon), Vercel production responds (`/api/status` 200, auth redirect 307), Blob adapter compiles and is selected under `VERCEL`.
- Embedding backfill (67 fact nodes + 16 items in the eval archive), cross-domain similarity candidates with model evidence.
- LLM path with a real model: provider/model labels, citation enforcement, grounding check (true claim passes, false claim rejected in a probe), feedback persists.
- Image upload end to end in the automated suite.

## UNVERIFIED
- Blob adapter at runtime in production (no upload was performed on the live site yet; local runs use fs).
- Interpretation quality with a frontier model (Claude Sonnet 5.5) — the prompt and grounding pipeline are ready; needs `ANTHROPIC_API_KEY`.
- Embedding similarity as *insight*: it clusters by language/region/genre more than sensibility.
- Canvas performance above a few hundred objects; graph view above a few hundred nodes.

## RISKS
- **Product**: with only an 8B local model, the "interpretation" layer is not trustworthy; shipping it unguarded would violate the directive's no-false-understanding rule. The grounding check makes it safe but sparse.
- **Cost**: a hosted LLM makes interpretations cost real money per run (~2–6k tokens generation + ~1–3k judge); budget per workspace before Gate 6.
- **Ops**: local dev currently points at the production Neon database (`web/.env.local` from `vercel env pull`); use a Neon branch or `MOTIVE_DB=memory` for local experiments to keep production clean. The gate-tester account on Neon contains test data.
- **Legal/privacy**: unchanged (private by default; Blob private; TMDB attribution still pending when enabled).

## DECISION
**CONTINUE** — with the explicit condition that the LLM interpretation feature stays in "rules + embeddings + grounded LLM" mode and is re-evaluated with a frontier model before Gate 6.

## NEXT STEPS
1. Add `ANTHROPIC_API_KEY` (locally and as a Vercel env var) and re-run the four passes in `docs/GATE4-LLM-EVAL.md`; record verdicts.
2. Create a Neon branch for development and point `.env.local` at it; clean test data from production.
3. Perform one real image upload on the live site to verify the Blob adapter in production.
4. Gate 6: five to eight real users through the first-session loop on https://motive-blue.vercel.app with the four validation questions.
5. Performance tests (1,000 canvas objects; 500-node graph) and the post-MVP backlog (scene capture, extension, account sync, Taste Portrait).
