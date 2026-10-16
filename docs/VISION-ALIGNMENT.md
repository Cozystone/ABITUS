# MOTIVE — Vision Alignment: Audit, Gaps, Architecture, Integrations, Roadmap (2026-10-16)

Response to the *Master Vision & Product Realignment* directive, Steps 1–5. Everything marked **verified** points at a test, a commit or a captured observation; everything else is labelled hypothesis or unverified. Vocabulary from the directive: GREEN demonstrated · YELLOW unverified/constrained · RED blocked.

## STEP 1 — Current-state audit (verified capability matrix)

Repository `D:\0.MOTIVE` at commit `86a9619`; production https://motive-blue.vercel.app (Neon Postgres + private Blob, `MOTIVE_AI_PROVIDER=none`). Evidence files: `docs/STATUS-REPORT.md` (rev. 4), `docs/GATES.md`, `docs/UI-RECONSTRUCTION.md`, `docs/PERFORMANCE.md`, `docs/GATE4-LLM-EVAL.md`, `docs/MOBILE-CAPTURE.md`.

| Vision area (§) | Implemented | Status | Evidence |
|---|---|---|---|
| Universal capture (§4.2, §5.1) | Text/URL/quote/note/image through one modal, phone screen and PWA share target; providers MusicBrainz, Wikidata, OpenGraph/oEmbed, TMDB (key optional); source + provenance + confidence per entity | **GREEN** (web/PWA) · YELLOW (real devices) | `gates.spec` G2, `ui.spec` F, `mobile-capture.spec` 4/4 (Pixel emulation) |
| Three-layer ontology (§5.2) | world / personal / interpretation relations with evidence, status, provider; rule candidates (shared maker, shared attribute, same era bounded, placed_near), embedding similarity | **GREEN** | G3, `ui.spec` D, `rules.test.ts` |
| Automatic enrichment in background (§4.2) | Enrichment runs *before* the save response (provider lookups inside `/api/capture/resolve`); cover caching runs after the response | **YELLOW** — save is fast for notes, but catalogue matches still wait on providers (1–4 s) | timings in `gates.spec` G2 logs; cover cache `cover-cache.test.ts` |
| Gallery / Board / Constellation / Insights on one archive (§7.1) | One URL `/w/world?view=…`, same rows; masonry with typed cards; canvas-core (own implementation from tldraw/Excalidraw REA); Cytoscape with layers legend; Insights sentence + change over time | **GREEN** | `ui.spec` A–G 10/10, screenshots `docs/screenshots/` |
| Swiss-modernist design system (§7.1) | Tokens, Inter + Pretendard + Newsreader, app shell, reduced motion, 1440/1024/768/390 | **GREEN** | `docs/DESIGN-SYSTEM.md`, GATE G |
| AI interpretation with evidence (§5.2, §11) | Hypotheses cite entity ids, deterministic grounding judge requires verbatim quotes, provider/model labelled, feedback agree/partial/disagree | **GREEN** pipeline · **RED** quality with 8B local models (llama3.1 best of three; exaone cannot load; dolphin games the judge) | `gate4-llm.spec` 3/3, `docs/GATE4-LLM-EVAL.md` Pass 5 |
| Taste evolution over time (§5.3) | "Change over time" bars + "Lately" strip + "worth another look" daily pick on Home | **YELLOW** — counts per week only; no emerging/receding-interest detection | `InsightsView.tsx`, `HomeHero.tsx` |
| Discover / life translation (§6.4) | Three modes with reasons and evidence; save / tried / dismiss feedback; experiences table | **YELLOW** — rules + catalogue neighbours, no real-world (place/activity) sources | G4, `DiscoverPanel.tsx` |
| Impression capture (§6.5) | "Lived" textarea in the detail panel; hypothesis feedback buttons | **YELLOW** — no one-tap impressions, no voice | `DetailPanel.tsx` |
| Daily MOTIVE (§6.3) | Not built. Home shows recently kept + one rediscovery + new connections, but no finite daily unit | **RED (not started)** | — |
| Import existing context (§4.1) | Not built. Only JSON export exists | **RED (not started)** → first slice delivered in this phase (see below) | `app/api/export` |
| Mobile app (§7.2) | PWA (manifest, share target, bottom nav, `/m/capture`); no native iOS/Android app, no camera recognition, no widgets/shortcuts | **YELLOW** | `docs/MOBILE-CAPTURE.md` |
| Profile / portfolio / sharing (§8, §9) | Not built; privacy flag `excluded_from_ai` per item; JSON export | **RED (not started)** | schema `privacy` |
| Personal context gateway / MCP (§10) | Not built | **RED (not started)** | — |
| Business instrumentation (§15) | No analytics events, no cohorts, no billing | **RED (not started)** | — |
| Stabilization (§16, P0) | dev/prod separation, prod upload/Blob/canvas smoke, canvas 1,000 objects, graph focus-first, regression suites | **GREEN** (graph ≥ 400 nodes YELLOW) | STATUS-REPORT rev. 3/4, `perf.spec`, `prod-smoke.spec` |
| REA evidence (§17) | tldraw, Excalidraw, Are.na, Cytoscape, Sigma, Pinterest grid, Cosmos blur-up, Squoosh share target — captured, cited in docs; VSCO/mymind/Obsidian/Figma/Miro not observed | **GREEN** for what is claimed | `research/rea/*` |

Test baseline after this phase's last change: unit 30/30, Playwright 23/23 (gates 6, Gate 4 LLM 3, mobile 4, UI 10), production smoke 1/1.

## STEP 2 — Strategic gap analysis

| Area | Gap | Why it matters for the loop | Severity |
|---|---|---|---|
| UX | Views are good; the *first five minutes* are still "empty archive + sample cards". No import, no imported-interest landscape. | Vision §4.1 "I have barely done anything, but MOTIVE already understands my world." | High |
| Import | Nothing. Official APIs are heavily gated (see Step 4); user-export files are the only path open today. | Engine A does not exist. | High |
| Capture | Save works, but catalogue enrichment blocks the response; no voice; no one-tap impressions; no camera recognition. | Engine B friction. | Medium |
| AI quality | Local 8B models produce generic interpretations; no Gemma 4 tested yet (not installed); no second-model judge. | Insights view earns its name only with better models. | High (product), Low (engineering risk — adapters exist) |
| Daily return value | No finite daily unit; Home is a status page. | Loop §6 breaks at REDISCOVER. | High |
| Social discovery | Nothing; consent/abuse design missing. | §9 is a growth hypothesis, sequenced after identity. | Medium (later) |
| Identity | No profile, no public board, no portfolio export besides raw JSON. | §8 is the sharing engine. | Medium (later) |
| External AI interoperability | No MCP server; no scoped tokens; no audit log. | §10 is the long-term moat; dependencies (OAuth 2.1, public endpoint) are known. | Medium (later, but architecture should not block it) |
| Business instrumentation | No activation/habit/discovery metrics; no billing. | §15 cannot be measured. | High (cheap to start: event table) |

## STEP 3 — Architecture alignment

**Reuse unchanged**: entity/relation/source schema (three layers, provenance, confidence, privacy), provider adapters, embeddings, grounding judge, canvas-core, storage adapters, cover cache, app shell + views, test suites, REA evidence.

**Extend**
- *Import pipeline* (this phase): `import_job` table (source, status, counts, errors, file digest), parsers for user-export formats producing `EntityCandidate[]` with `provider: "import:<source>"`, deduplication against `externalIds`/`(kind,title,year)`, batched enrichment through the existing providers, resumable job runner.
- *Background enrichment* (next): move catalogue lookups after the save response the way the cover cache already does (`after()`), writing `enrichmentStatus` on the entity; the card shows "identifying…" then upgrades.
- *Events table* for §15 metrics (first capture, first import, first discovery, return visits); no third-party analytics by default.
- *Daily MOTIVE* as a materialised "today" row per workspace (one resurfaced item, one connection, one discovery, one small experiment), built from existing stats + relations.
- *Impressions*: one-tap reactions stored as `taste_signal` rows (kind = impression, weight) — table exists.
- *Context gateway*: a scoped-token table + a read-only MCP server reading the same services (`listEntities`, `neighborhood`, `listRelations`), audit log table. No new data store.

**Redesign later**: Discover sources (real-world places/activities), Insights (emerging/receding interest detection from signals over time).

**Replace**: nothing. The directive's "do not restart" holds; no component needs a rewrite.

## STEP 4 — Official integration feasibility (researched 2026-10-16, documentation + public sources; no credentials tested)

| Provider | Official path | What we can read | Gate | Classification |
|---|---|---|---|---|
| **Spotify** | Web API, OAuth. Development mode: ≤ 5 allow-listed users, app owner must hold Premium; extended quota only for organisations with an established legal entity, a launched service and **≥ 250k MAU**, review up to six weeks (Spotify quota-modes page, fetched). | Library, playlists, top items — only for ≤ 5 users until extended | 250k MAU chicken-and-egg | **SUPPORTED WITH RESTRICTIONS** (dev mode only) → **USER EXPORT ONLY** for launch: "Download your data" JSON (Playlist, Your Library, Streaming History with URIs; Spotify support page, fetched) |
| **Apple Music** | MusicKit (JS/iOS). Developer token needs a paid Apple Developer Program membership; library access needs a Music User Token that expires after ~6 months without server-side refresh (third-party guides; Apple docs not fetched). | Library songs/albums/playlists, recently played | $99/yr program + per-device user token | **PARTNER-FREE, SUPPORTED WITH RESTRICTIONS** (needs the paid program; verify against Apple docs before building) |
| **Pinterest** | API v5 OAuth. Trial access: read scopes (`boards:read`, `pins:read`, `user_accounts:read`), ~1,000 req/day, business account required to register; Standard access needs a manual review with a demo video (community/third-party reports; official docs not fetched). | Own boards and pins | Manual review, approval queues of days–weeks | **PARTNER APPROVAL REQUIRED** → user export (Pinterest "Request your data") **USER EXPORT ONLY** until approved |
| **YouTube** | Data API v3, `youtube.readonly` is a *sensitive* scope → Google OAuth verification (up to ~10 days, brand verification separate); testing mode refresh tokens expire after 7 days; 10,000 units/day per project. | Playlists, liked videos, subscriptions | Verification + quota | **SUPPORTED WITH RESTRICTIONS** (verification needed before public use); Takeout playlists CSV as **USER EXPORT** fallback |
| **Google Photos** | Library API restricted to app-created content since 2025-03-31; **Picker API** is the sanctioned way to let a user select photos (Google developers blog, fetched). | Only what the user picks, session by session | No bulk library read | **SUPPORTED WITH RESTRICTIONS** (Picker only); Takeout for bulk |
| **Instagram** | Basic Display API shut down 2024-12-04; "Instagram API with Instagram Login" targets business/creator accounts; no documented endpoint for *saved* posts. | Own media (business/creator), not saved collections | No saved-posts access | **NOT CURRENTLY AVAILABLE** for saved posts; **USER EXPORT ONLY** (Meta "Download your information" includes saved) |
| **Browser bookmarks** | Netscape bookmark HTML export (all major browsers) | Titles, URLs, folders, add dates | none | **USER EXPORT ONLY — built this phase** |
| **Letterboxd / film lists** | Export ZIP (`watched.csv`, `diary.csv`, `ratings.csv`, `watchlist.csv`); import format columns documented (Title, Year, Directors, Rating, WatchedDate, tmdbID, imdbID, LetterboxdURI; letterboxd.com/about/importing, fetched) | Films with year, rating, watched date | none | **USER EXPORT ONLY — built this phase** |
| **ChatGPT memory** | Data export ZIP with `conversations.json` (tree-structured `mapping`); no memory API | Conversations only; "memory" text must be pasted by the user | none | **USER EXPORT ONLY** (paste summary; parser for `conversations.json` later) |
| **Sign in with ChatGPT** | Limited trial for selected commercial partners via interest form; ChatGPT-plan usage open to open-source/personal projects (developers.openai.com, search result) | Identity | Partner selection | **PARTNER APPROVAL REQUIRED** |
| **ChatGPT access to MOTIVE** | Plugins/Apps built on a remote MCP server, submitted to the directory with review; organisation verification required (OpenAI developer docs index, fetched; details from third-party guides) | Our own data, read-only tools | Review + org verification | **SUPPORTED WITH RESTRICTIONS** (buildable now; listing needs review) |
| **Claude** | Custom connectors (remote MCP) on Free (1 connector), Pro, Max, Team, Enterprise; server must be publicly reachable; OAuth or header credentials (support.claude.com, fetched) | Same MCP server | none beyond OAuth 2.1 | **OFFICIALLY SUPPORTED** |
| **Local models** | Ollama `gemma4` tags: e2b 4.6–7.5 GB, e4b 6.6–9.5 GB, 12b 7.7–8 GB, 26b 16–19 GB, 31b 19–20 GB; vision + tools + thinking (ollama.com/library/gemma4, fetched). **Not installed** on this machine (installed: llama3.1, dolphin3, exaone3.5, nomic-embed-text). | — | download 5–20 GB | **YELLOW** — evaluation pending installation (ask before pulling) |

Conclusion for Engine A: at launch the only paths that need no partner approval are **user export files** and **Claude connectors**. Every OAuth import either caps users (Spotify 5), needs a paid program (Apple), a manual review (Pinterest, YouTube) or does not expose the data (Instagram saved, Google Photos bulk). The import pipeline is therefore built export-first with an adapter interface that OAuth sources can plug into once approvals exist.

## STEP 5 — Roadmap (dependency-aware)

| # | Milestone | User-facing outcome | Technical tasks | REA / research | Tests & acceptance | Validation | Status |
|---|---|---|---|---|---|---|---|
| M0 | Stabilization | Reliable prod | done | — | gates, perf, prod smoke | — | GREEN |
| M1 | Consumer UI | Four views, shell, capture | done | Pinterest/Cosmos | ui.spec A–G | Gate 6 user sessions pending | GREEN / YELLOW |
| **M2a** | **Import v1 — export files** (this phase) | Upload a bookmarks file, a Letterboxd ZIP/CSV, a Spotify data export, a plain list → items appear in Gallery with provenance "imported from …" and are enriched over time | `import_job` table, parsers, dedupe, batched enrichment, `/w/import` page, progress + failures, "review & exclude" | formats verified from official pages (above) | parser unit tests 10/10; `e2e/import.spec.ts` 2/2 (bookmarks + Letterboxd → entities with provenance, re-import 0 created, Spotify album identified via MusicBrainz + cover cached) | time-to-first-meaningful-archive on 3 real exports (not yet measured) | **GREEN (technically works) · YELLOW (user value unmeasured)** |
| M2b | Import v2 — OAuth adapters | Connect Spotify (dev mode, ≤ 5 testers), YouTube (after verification), Google Photos picker, Pinterest, Apple Music | adapter interface, AES-GCM token storage, PKCE, incremental sync, disconnect, `/w/connect` | permission tests with real accounts | 26 unit + `connect.spec` 4/4 with the mock provider | partner approvals tracked in `docs/INTEGRATIONS.md` | **code GREEN · real providers YELLOW (credentials) · Pinterest RED (storage forbidden)** |
| M3 | Background enrichment + impressions | Save returns after ≤ 1.5 s even when catalogues are slow; cards show "identifying…" and upgrade; one-tap impressions | `lib/enrich.ts` queue (pending flag + after() + cron + client pull), `lib/impressions.ts` | — | GATE K; import enrichment e2e | capture completion time (not yet measured on users) | **GREEN** |
| M4 | Daily MOTIVE | One finite "today" card set; no streaks | `lib/services/daily.ts`, `DailyMotive.tsx`, `/api/daily` | — | GATE J (≤ 4 slots, deterministic within the day, feedback → taste signals) | voluntary return rate (not yet measured) | **GREEN** |
| M5 | Metrics events | Activation/habit/discovery funnels | `event` table, server-side emit, admin query | — | unit | baselines from first cohorts | not started |
| M6 | Model evaluation | Gemma 4 e4b/12b on Gate 4 with a second judge | pull models (approval), `gate4-compare.ts` extension, Korean prompts | — | Gate 4 rubric incl. Korean | cost/latency table | blocked on download approval |
| M7 | Profile & public boards | Shareable profile, selective | profile table, public routes, privacy review | Are.na profiles (existing), Cosmos | e2e visibility matrix | share rate | not started |
| M8 | Context gateway + MCP | Claude connector (read-only), ChatGPT plugin submission | bearer tokens + audit log + 4 read-only tools at `/api/mcp` (OAuth 2.1 server still missing for ChatGPT) | OpenAI/Anthropic docs | `mcp/server.test.ts`, `connect.spec` gateway test | connector added to Claude (owner) · ChatGPT org verification | **GREEN for Claude (token header) · YELLOW ChatGPT** |
| M9 | OUR MOTIVE / Taste Exchange / A Day For Us | Shared discovery | consent model first | — | abuse/consent review | invite-to-activation | not started |

Fail-fast rows (§19): M2b RED until any provider approval exists; M6 YELLOW until Gemma 4 is installed; M8 depends on a public HTTPS endpoint with OAuth 2.1 (Vercel is fine).

Recommendation: **CONTINUE** with M2a now (no approvals, no cost, highest first-session value), M3–M5 next, M6 as soon as a model download is approved.
