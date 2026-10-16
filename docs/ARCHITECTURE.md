# MOTIVE — Architecture Decision Record (Phase 2)

Status: ACCEPTED for MVP · Date: 2026-10-16 · Inputs: `research/rea/README.md`

## 1. Principles

1. **One data model, many views.** Archive, Canvas, Connection and Dashboard render the same records.
2. **Provenance is separate from interpretation.** `Source` (where it came from) ≠ `CulturalEntity` (what it is) ≠ `TasteHypothesis` (what the AI thinks it means). AI text is never written into metadata fields.
3. **User placement is sacred.** Canvas positions are stored per object and never overwritten by automation; AI layout is a suggestion that produces a *new* arrangement the user applies.
4. **Replaceable providers.** Metadata lookups, embeddings, LLM reasoning, object storage and the database driver are behind interfaces with at least one zero-key implementation so the product runs end-to-end on a laptop.
5. **Fail loudly.** Every AI insight carries `confidence`, `evidence[]`, `counterexamples[]`, `status` (proposed / agreed / partially_agreed / rejected / other_reason) and the provider that produced it.

## 2. Stack (final)

| Layer | Choice | Why (evidence) |
|---|---|---|
| Framework | Next.js (App Router) + TypeScript + React | directive candidate; Are.na is Next.js (`research/rea/arena`) |
| Styling | Tailwind + CSS variables, editorial type scale | design system owned by MOTIVE |
| Canvas | **Own implementation** (`src/lib/canvas-core` + DOM renderer) | tldraw license is not permissive; mechanisms were learned and re-implemented (`research/rea/tldraw`, `excalidraw`) |
| Spatial index | `rbush` (MIT) | same structure tldraw uses incrementally |
| Graph view | `cytoscape` (MIT) | compound nodes, stylesheet selectors, cose layout (`research/rea/cytoscape`); Sigma as scale-up path |
| Database | PostgreSQL + `pgvector` via Drizzle ORM. Driver: `pg` when `DATABASE_URL` is set, otherwise embedded **PGlite** (WASM Postgres with `vector` extension) file-backed in `./data/pglite` | zero-infra dev and tests; identical SQL in prod |
| Auth | Email + password (bcryptjs), opaque server sessions in `session` table, httpOnly cookie | minimal, no third-party dependency for MVP |
| Object storage | `StorageAdapter`: local filesystem (`./data/uploads`) now; S3-compatible adapter behind env | directive: S3-compatible |
| Images | `sharp` → named variants `thumb(400)`, `display(1200)` at upload | Are.na named-variant pattern |
| Metadata providers | OpenGraph/oEmbed (URLs), **MusicBrainz** (music, no key), **Wikidata** (films/people/works, no key), TMDB (films, optional key) | real APIs with no-key paths; ToS-respecting rate limits |
| AI | `AiProvider` interface: `anthropic` (if `ANTHROPIC_API_KEY`), `ollama` (local, if reachable), `none`. Embeddings: `ollama` (`nomic-embed-text`) or `none`. When `none`, relation candidates come from the **rule-based ontology matcher** and are labeled `provider: "rules"` | no fabricated AI; honest fallback |
| Tests | Vitest (unit, canvas math, diff/undo, ontology), Playwright (gates G1–G5) | reproducible gate scripts |

Dedicated graph DB: **not used**. `entity_relation` is a relational edge table with indexes on both ends; traversal depth ≤ 3 is done in SQL (recursive CTE). Re-evaluate at >100k edges.

## 3. Core data model

```
user(id, email, password_hash, display_name, created_at)
session(id, user_id, expires_at)
workspace(id, owner_id, name, created_at)

source(id, workspace_id, kind: url|upload|text|manual|api, url?, provider?, title?,
       oembed jsonb?, opengraph jsonb?, file_key?, mime?, width?, height?, sha256?, created_at)

cultural_entity(id, workspace_id, kind: image|text|url|film|music|album|artist|person|place|object|brand|artwork|video|experience|note,
       title, subtitle?, description?, year?, external_ids jsonb {wikidata?, musicbrainz?, tmdb?, isbn?...},
       attributes jsonb (kind-specific: film{director, runtime}, music{artist, duration, preview_url}, quote{text, author}),
       primary_source_id?, cover_file_key?, embedding vector(768)?, privacy: private|excluded_from_ai, created_at, updated_at)

collection(id, workspace_id, name, description?)      -- Are.na "channel"
collection_item(collection_id, entity_id, position)     -- Are.na "connection"

canvas_document(id, workspace_id, name, camera jsonb {x,y,z}, view_mode, created_at, updated_at)
canvas_object(id, canvas_id, entity_id?, kind: entity|note|group|section|connector,
       x, y, w, h, rotation, z_index, parent_id?, props jsonb, created_at, updated_at)

entity_relation(id, workspace_id, from_entity_id, to_entity_id, predicate,
       layer: world|personal|interpretation, source_kind: user|provider|ai|rules, provider?, confidence,
       evidence jsonb, created_at)

taste_signal(id, workspace_id, entity_id, kind: saved|viewed|liked|disliked|revisited|experienced, weight, created_at)
taste_hypothesis(id, workspace_id, title, statement, evidence jsonb[], counterexamples jsonb[], confidence,
       provider, status: proposed|agreed|partially_agreed|rejected|other_reason, user_note?, created_at, updated_at)
experience(id, workspace_id, entity_id?, note, happened_at, reaction?)
recommendation(id, workspace_id, mode: adjacent|cross_domain|serendipity, entity_json, reason, evidence jsonb, status)
generated_artifact(id, workspace_id, kind: portrait|film|board, file_key, params jsonb, created_at)
```

## 4. Module boundaries

```
web/src
  lib/db            drizzle schema, client (pg | pglite), migrations
  lib/auth          password hashing, sessions, current user
  lib/storage       StorageAdapter (fs, s3)
  lib/media         sharp variants, sniffing
  lib/capture       classify input → fetch provider → entity+source (universal capture)
  lib/providers     opengraph, musicbrainz, wikidata, tmdb (each: resolve(query) → candidates)
  lib/ontology      predicate vocabulary, world-graph extraction from attributes, rules matcher
  lib/ai            AiProvider, EmbeddingProvider, anthropic/ollama/none, insight generation
  lib/canvas-core   camera math, diff/history, rbush index, selection, grouping (pure TS, tested)
  app/(auth)        login / register
  app/w/[ws]        archive | canvas | graph | dashboard | discover
  app/api           route handlers (capture, canvas batch patch, relations, insights, feedback, discover)
```

## 5. Licenses and costs

- Dependencies in use are MIT/ISC/Apache-2.0 (Next.js, Drizzle, rbush, cytoscape, sharp, bcryptjs, pglite). tldraw not used.
- External APIs: MusicBrainz (free, 1 req/s, UA required), Wikidata (free, UA required), TMDB (free key, attribution required), OpenGraph (public pages only). None stores third-party images permanently except user uploads; remote images are hot-linked with the source retained.
- AI cost: zero in `none`/`ollama` mode. Anthropic mode budgeted per insight call (~2–6k tokens).

## 6. Risks carried forward

- YELLOW: AI insight quality is unverified until Gate 4 runs with a real LLM provider.
- YELLOW: Scene capture (vision) deferred; model licensing for SAM/Grounding DINO to be checked before Phase 2 of product.
- GREEN: Canvas, capture, ontology are implementable with verified mechanisms.
