# Gate 4 — LLM Interpretation Evaluation (2026-10-16)

**Model under test**: `llama3.1:latest` (8B, Q4, Ollama 0.40.3, RTX 5080) for generation and grounding; `nomic-embed-text` (768-d) for embeddings. Postgres: Neon (pgvector 0.8.6).
**Archive**: clean account `eval-archive@motive.local` (see `web/e2e/fixtures.ts`), 16 saved items captured through the real providers, 67 provider fact nodes, all embedded.

| kind | items (provider) |
|---|---|
| film | In the Mood for Love, Chungking Express, Paris, Texas (Wikidata); Columbus 2017 (manual, no match) |
| place | Barbican Estate, Teshima Art Museum, Rothko Chapel (Wikidata) |
| object | Eames Lounge Chair, Leica M3 (Wikidata); Braun SK 4 (manual, no match) |
| artwork / person | Seagram murals; Tadao Ando (Wikidata) |
| music | Blue in Green (Miles Davis), *Journey in Satchidananda* (Alice Coltrane), 坂本龍一 (MusicBrainz) |
| text | "Less, but better." — Dieter Rams |

## What the non-LLM layers produced (for comparison)

Rule candidates (all correct, all with evidence): shared maker *In the Mood for Love* ↔ *Chungking Express* (Wong Kar-wai), *Rothko Chapel* ↔ *Seagram murals* (Mark Rothko); shared attribute *Journey in Satchidananda* ↔ *Blue in Green* (jazz / modal jazz, across domains), *Paris, Texas* ↔ *In the Mood for Love* (drama, France co-production), *Rothko Chapel* ↔ *Teshima Art Museum* (art museum).
Embedding similarity (cross-domain, cosine ≥ 0.62): 坂本龍一 ↔ Tadao Ando 0.75, Tadao Ando ↔ Teshima Art Museum 0.68, Teshima ↔ Seagram murals 0.67, 坂本龍一 ↔ *Journey in Satchidananda* 0.66, Barbican Estate ↔ Tadao Ando 0.65, Eames Lounge Chair ↔ Rothko Chapel 0.64. Mostly "Japanese", "jazz", "modern art/design" clusters: plausible, shallow, honest about what they are.

## Pass 1 — baseline prompt (12.6 s)

| Hypothesis | Cross-domain | Cites real ids | Psychology-free | Counterexample | Verdict |
|---|---|---|---|---|---|
| "Simple, modern, unadorned aesthetic" — minimalism across Sakamoto/Coltrane, Leica/Eames, Rothko Chapel/Columbus, Seagram/ITMFL | yes | yes | yes | yes (Paris, Texas; Chungking) | **Partly useful.** Generic label the directive warns against; one note cites the manual "Columbus" item that has no data. |
| "Emphasis on texture and materiality" | yes | yes | yes | yes | **Weak.** Note claims jazz albums "feature tactile textures in their cover art" — no cover-art data exists; fabricated. Counterexample contradicts Ando's known materiality. |
| "Quiet, contemplative atmosphere" — Rothko Chapel, Barbican, Teshima, Seagram, ITMFL vs Chungking Express | yes | yes | yes | yes, apt | **Useful.** Defensible reading; the Chungking counterexample is right. |
| "A focus on the present moment" | yes | yes | yes | yes | **Low value.** Vague, reuses the same pairs as the other three. |

Structural rules held: every hypothesis cited valid ids, statements were tentative, no personality language. Weakness: the same item pairs recur in all four; one fabricated property.

## Pass 2 — tightened prompt with a concrete example phrase (6.3 s)

The model **parroted the example** ("long static takes and bare concrete both make time feel slow") and misattributed it: "Blue in Green, Chungking Express, Seagram murals → use of bare concrete". Only one note used the requested "(general knowledge)" marker. Verdict: **worse**; example phrases leak straight into 8B output. The example was removed from the prompt.

## Pass 3 — model-judged grounding (10.6 s)

A second llama3.1 call judged each note as supported/unsupported. It approved a note while writing "no cited items are relevant to the statement" as its reason. Verdict: **an 8B judge is too lenient to be trusted**; its opinion was discarded as a mechanism.

## Pass 4 — deterministic grounding (16.2 s, shipped)

The judge must now copy a verbatim fragment of the cited item's listed data; the code checks that the fragment really occurs in the data (normalised substring). Notes marked "(general knowledge)" bypass the check at a confidence penalty.
Result on the eval archive: **10 of 10 data-backed notes dropped**, 2 hypotheses survived on general-knowledge notes only (confidence 0.4), and one of those is wrong ("Rothko's architecture … Brutalist" — the chapel is by Philip Johnson). Probe on hand-written notes: a true claim with a matching fact passes (`directed_by: Wong Kar-wai` quoted), a false claim is rejected, a true-but-unquoted claim (modal jazz tags) is rejected. Precision is high, recall is limited by the small model's ability to quote.

## Verdict

- **Pipeline: GREEN.** Citation enforcement, provider/model labelling, counterexamples, feedback → taste signals, and deterministic grounding all work and are covered by `web/e2e/gate4-llm.spec.ts` and `e2e/gates.spec.ts`.
- **llama3.1 8B as the interpretation model: RED.** It produces fluent, structurally valid hypotheses, but roughly half the evidence notes assert properties that are not in the data and sometimes not true. Under strict grounding almost nothing survives. It cannot be shipped as MOTIVE's "interpretation layer" without misleading users.
- **Embeddings (nomic-embed-text): GREEN as a candidate source**, YELLOW as insight: similarity reflects language/region/genre more than sensibility.
- **Recommendation: CONTINUE with a stronger model.** The same pipeline runs unchanged with `ANTHROPIC_API_KEY` (Claude Sonnet 5.5). Re-run this document's four passes there before Gate 6. Keep llama3.1 as an offline fallback for rule-augmentation only, with the grounding check on.

## Reproduce

1. `ollama serve` (if `~/.ollama/models` is a junction, set `OLLAMA_MODELS` to the real directory; Ollama 0.40 fails to read manifests through junctions), `ollama pull llama3.1 nomic-embed-text`.
2. `web/.env.local`: `OLLAMA_URL=http://127.0.0.1:11434` (or the port you used), optional `DATABASE_URL`.
3. `pnpm dev --port 3131`; register the eval account; capture the 16 items above; `POST /api/embeddings`; `POST /api/relations?action=propose`; `POST /api/insights` (repeat to see variance).
4. `pnpm exec playwright test e2e/gate4-llm.spec.ts`.
