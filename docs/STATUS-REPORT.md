# ABITUS — Status Report · 2026-12-02 (rev. 9, taste ranking measured on synthetic people)

| Item | Verdict | Evidence |
|---|---|---|
| Home ignored imported taste | **FIXED** | at `9dffe2c`, home and palette ranked by `picksOnly`, which excludes every row with `importJobId`; a YouTube-only archive had no effect on order. Ranking now uses everything kept, weighted. The library / picks separation on screen is unchanged. |
| Synthetic-user simulator | **GREEN** | `lib/sim/`, `pnpm simulate:users`; 5,000 people in under a minute, no cost |
| New ranker on home and palette | **GREEN (synthetic)** · **YELLOW (no real-person evaluation, owner's archive not tried)** | full home wall, top 12, held-out world: nDCG 54.5 → 66.3, interests covered 84.7 → 92.7%, works outside every interest 41.1 → 23.7%. Harsher world: 46.0 → 60.8, 82.2 → 91.2%, 49.6 → 28.7%. Without the unseen side: 71.5 / 64.4. |
| Regression | **YELLOW** | unit 151/151; e2e ui + gates 23 of 24. GATE M fails: it expects the old search results, which `/w/search` no longer renders (`CatalogResults`). One pre-existing lint error in `app/w/home/page.tsx` (`Date.now()` in render). |
| Not done | — | which words are asked of providers is unchanged (top 8 by weight, one per page); the home wall's unseen share is fixed at 15% and ignores the Discover slider; — |
| Production | **GREEN (anonymous read-only checks)** | commit `632fb2e` pushed to GitHub and deployed to https://motive-blue.vercel.app; landing and login 200, `/w/home` redirects to login, `/api/palette` and `/api/daily` 401, unknown `/@handle` 404, status ok. The signed-in home was not looked at. |

---

# (previous) Status Report · 2026-11-14 (rev. 8, engine everywhere, assistant bar)

## CURRENT STATUS
| Item | Verdict | Evidence |
|---|---|---|
| Today (Home) composed by the engine | **GREEN (synthetic tests)** · **YELLOW (no real-archive evaluation)** | `lib/engine/today.ts`, `services/daily.ts`; state seeds (14 days of keeping and saying), day-angle seeds, resonance-ranked mirror, one unseen slot; `today.test.ts` 12 tests; GATE J |
| Discover on the engine | **GREEN (local, live providers)** | `services/discover.ts`: resonance picks fact hubs, the tying word and thin sides; providers answer; the mirror arranges; no editorial prompt list, no random pick; unseen ceiling control 0–40%; GATE O |
| Bridges (articulation points of the person's graph) | **GREEN** | `bridges()` in `resonance.ts`, 2 tests |
| Assistant as a docked bar (not a modal) | **GREEN** | `components/assistant/AssistantBar.tsx`; top-bar capture button and mobile "+" tab removed; GATE A, F, L |
| Wordmark smaller with open tracking | **GREEN** | `components/brand/Logo.tsx`, `public/brand/abitus-wordmark.svg` |
| Explanatory copy removed (sample-world sentences, slogans, hints, purposes, onboarding steps) | **GREEN** | `lib/i18n.ts` (42 keys deleted), gallery, home, landing, auth, graph, insights, studio, discover |
| Regression | **GREEN except one known RED** | unit 126/126; Playwright 38 of 39 pass (ui 18, gates 6, gate4-llm 1 of 2 + 1 not run, mobile 4, import 2, connect 4). `gate4-llm` "hypotheses…" fails: the local model's 7 evidence notes were all dropped by the grounding check — the unsolved interpretation-quality problem, not a regression. GATE 2 and GATE B each failed once on a provider timeout and passed on rerun. |
| Assistant as a secretary (asks routed without a model: lately / quiet / near / find; questions offered from the archive) | **GREEN** | `lib/assistant/{plan,index}.ts`, `GET /api/assistant`; `plan.test.ts` 8; GATE P |
| Assistant model is swappable by configuration | **GREEN (structure)** · **YELLOW (no hosted model tried: no key)** | `lib/ai/providers.ts` registry + `OpenAICompatibleProvider`; roles `interpret` / `assistant`; `lib/assistant/model.ts` is the only place the assistant calls a model. Set `MOTIVE_ASSISTANT_PROVIDER`, `MOTIVE_ASSISTANT_MODEL`, and the vendor key. Spoken answers run only when the assistant has its own model; `/api/status` reports `ai.assistant.prose`. |
| Home shelves (rows around a maker, a word, what has gone quiet; samples when empty) | **GREEN** | `lib/services/home.ts`, `app/w/home/page.tsx`; GATE P. On the 17-item eval archive only the quiet shelf qualifies. |
| YouTube sync in production | **GREEN** | read-only query of production (2026-11-14): account `connected`, job `done`, 286 videos created, 0 failed, 7 playlists (195 liked, 91 on named playlists), dates 2019–2026 |
| A bulk source no longer swamps the portrait; the day kept, not the day imported | **GREEN (unit)** · **YELLOW (not yet seen on the owner's archive: needs a re-sync after deploy)** | `engine/provenance.ts`, `mirror.portrait` weights + tempering, `stateSeeds`, `listEntities` order; `provenance.test.ts` 6 |
| YouTube details (music vs video, topics, liked as a statement, every playlist) and refresh of earlier rows | **GREEN (unit)** · **YELLOW (live refresh not run yet)** | `connect/providers/youtube.ts` (`videos.list`), `connect/sync.ts` `refreshExisting`; adapters test |
| Trends (rising / fading) and years on Insights; year shelf on Home | **GREEN (unit, local)** | `engine/trends.ts` 4 tests, `InsightsView`, `services/home.ts` |
| YouTube as a source for Discover | **YELLOW (code only; not exercised against the live API)** | `providers/youtube-search.ts`, `services/discover.ts`; search.list costs 100 of 10,000 daily units, cached 6 h |
| Watch history | **YELLOW** | the YouTube API does not expose it; Takeout `watch-history.json` import added (`parseYoutubeHistory`, 2 tests), not yet run on a real export; the HTML export format is not parsed |
| Assistant on Gemini | **GREEN (local)** | `GeminiProvider`; key restricted to the Generative Language API, created in the ABITUS project; `gemini-flash-lite-latest` answers in about 1 s; answers are filtered to sentences that name listed titles (`assistant/ground.ts`, 3 tests); `scripts/assistant-check.mjs` |
| Assistant operates the app (model chooses from 14 checked actions; server acts) | **GREEN (local, Gemini)** | `assistant/actions.ts` (7 tests), `assistant/index.ts` `act`, `AssistantBar` runs navigate / open / refresh steps; `scripts/assistant-check.mjs`: open board, put on board, like, discover, sync, settings, small talk all did the right thing in about 1 s each. A sentence is no longer filed as a note when the model is silent. |
| Open sources in Discover (no account): pictures, writing, YouTube by key | **GREEN (local, live)** | `providers/open.ts` (Commons, AIC, Cleveland, Open Library, Wikipedia), `YOUTUBE_API_KEY` path in `providers/youtube-search.ts`; `scripts/open-sources-check.mts`, `scripts/discover-check.mjs`: 12 items, 6 kinds, 4 sources in 3–6 s on the eval account, which has no connected account. Openverse (504) and the Met (410) did not answer and are not used. |
| Re-sync refresh in production | **GREEN** | read-only query after the owner's re-sync: 286 refreshed, 198 video / 88 music, liked and playlists set; `scripts/prod-engine-check.mts`: portrait 60 / 40 against a raw 69 / 31, 27 state seeds, rising "Independent music", fading "Inspire" and "AI 관련" |
| Google OAuth for YouTube | **YELLOW (ready up to Google sign-in; the owner has not connected yet)** — keys installed in Vercel production and locally, deployed; `scripts/connect-check.mjs youtube` shows the card `ready` and the start step leaving for accounts.google.com with our client id, redirect URI and `youtube.readonly` | earlier state: | Google Cloud project `planar-night-514710-j4` (ABITUS): YouTube Data API v3 enabled, OAuth app External / Testing, one test user, web client "ABITUS web" with redirect URIs for production and `localhost:3131`. `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` still have to be put into Vercel and `web/.env.development.local` by the owner; no connection attempted yet. Google Photos redirect URIs not added. |
| Spotify app registration | **RED (blocked)** | the owner's Spotify account is not Premium, so the dashboard disables "Web API"; the form is filled but not saved |
| Real provider connections (Spotify, YouTube, Google Photos, Apple Music, Pinterest) | **RED (blocked on owner credentials)** | no `*_CLIENT_ID` / `*_CLIENT_SECRET` / `APPLE_MUSIC_*` set locally or in Vercel; code and mock loop pass (`connect.spec` 4/4) |
| Production (commit `13cf31c`; the assistant-secretary, model registry and home shelves are local only) | **GREEN (read-only checks)** | https://motive-blue.vercel.app — commit `13cf31c` deployed; landing serves the new wordmark and no slogan; `/api/daily` and `/api/search` 401 without a session; unknown `/@handle` 404. The logged-in smoke was not run, so no new test account was created in production. |

---

# (archived) rev. 7 · 2026-11-14 — rename + design v4

## CURRENT STATUS
| Item | Verdict | Evidence |
|---|---|---|
| Rename to ABITUS (UI, metadata, manifest, MCP server text) | **GREEN** | visible strings renamed; env names, cookie names, repo and the Vercel domain keep `motive` (changing them needs the owner) |
| Logo by Codex CLI | **GREEN** | `web/public/brand/abitus-{mark,wordmark,icon}.svg`, `components/brand/Logo.tsx`; open A with one vermilion block; app icons regenerated. Codex CLI had to be updated first (0.144.1 could not run the account's model). |
| Design v4 ("museum label, magazine cover", toned down to Apple Music-size titles) | **GREEN** | `docs/DESIGN-SYSTEM.md` v4; screenshots `docs/screenshots/` |
| Copy stripped of explanatory text | **GREEN** | leads, hints, blurbs and help lines removed across shell, home, gallery, capture, panel, insights, discover, studio, import, settings, connect, landing, auth |
| Korean relation labels + readable evidence | **GREEN** | `predicateLabel(id, locale)`, `humanizeEvidence()` |
| Local model path | **YELLOW** | port 11435 became a restricted proxy → dev now uses 11434; provider sets reasoning level and context; prompt no longer polluted by storage bookkeeping. gpt-oss:20b / qwen2.5:7b / llama3.1 all produce valid output but the grounding judge still drops every evidence note on the eval archive → interpretation quality remains unsolved |
| Regression | **GREEN** | unit 66/66; Playwright 32/32 (gates 6, Gate 4 LLM 3, mobile 4, UI 14, import 2, connect 3+1) |
| Assistant (one field files links, lists, lines, photos; answers questions from the archive; undo) | **GREEN** | `lib/assistant`, `/api/assistant`, sheet replaces the capture modal; `plan.test.ts` 7, GATE L |
| Engine: resonance (random walk with restart on the person's graph) + mirror (projection, bounded unseen side, no attention signals) | **GREEN (synthetic tests)** · **YELLOW (no real-archive evaluation)** | `docs/ENGINE.md`, `lib/engine/*`, 15 unit tests, GATE M |
| Associative search (words + meaning + resonance, mixed kinds) | **GREEN** | `lib/search`, `/w/search`, GATE M |
| ABITUS ID (`/@handle`, private by default, only chosen items) | **GREEN** | migration 0003, `lib/profile`, GATE N |
| Regression (after these) | **GREEN** | unit 92/92; Playwright 35/35 |
| Production | **GREEN** | https://motive-blue.vercel.app — commits `855a161`, `457fce4` deployed; prod smoke 1/1; `/api/search` 401 without a session, unknown `/@handle` 404; migration 0003 applied on first request |

## NOTES
- Fixed on the way: server-rendered images stayed blurred in strips; masonry features left holes; text sheets were sized for Latin only (Hangul is a full em wide); login helper and cover download were flaky under load.
- Next direction from the owner (2026-11-14): ABITUS as a shared taste portfolio with a public ID, an associative search/curation engine beyond images, and an AI assistant as the main way to file things.

---

# (archived) rev. 6 · 2026-10-17 — PART 16

## CURRENT STATUS
| Track / item | Verdict | Evidence |
|---|---|---|
| A · Design system v3 (warm white / near black / vermilion, Inter + Pretendard, editorial scale) | **GREEN** | `web/src/app/globals.css`, `docs/DESIGN-SYSTEM.md` v3; screenshots `docs/screenshots/{1560,1440,1024,768,390}-*.png`, before/after `compare-*.png` |
| A · Korean-first UI with English toggle | **GREEN** | `src/lib/i18n.ts` (ko/en copy), cookie `motive.locale`; `ui.spec` GATE I (rail reads 나의 세계, toggle → My World) |
| A · Sample world with real, licensed media (15 items) | **GREEN** | `public/samples/*.webp` from Wikimedia Commons PD/CC files, credits in `attributes.credit`; `1440-fresh-gallery.png`, `390-fresh-home.png` |
| A · Gallery rhythm (feature spans, hover quick-save, typographic quote/object cards) | **GREEN** | `Masonry.tsx` span-2 features with level-column guard, `MediaCard.tsx`; GATE B |
| A · Constellation as a map (image nodes, size by degree, layer colours) | **GREEN** | `GraphView.tsx`; `1440-constellation.png`; GATE D |
| A · Home as magazine + Daily MOTIVE | **GREEN** | `services/daily.ts`, `DailyMotive.tsx`; GATE J (≤ 4 finite slots, deterministic per day, feedback → taste signals) |
| B · Connected accounts framework + adapters (Spotify, YouTube, Google Photos Picker, Pinterest, Apple Music, mock) | **GREEN (code + mock loop)** · **YELLOW (real providers: no credentials, approvals pending)** · **RED (Pinterest storage: guidelines forbid storing API data)** | `src/lib/connect/*`, `/w/connect`, migration 0002; vitest 26 new tests; `e2e/connect.spec.ts` 4/4 (connect → Allow → sync 6 → re-sync 0 → disconnect; forged state rejected); stages per provider in `docs/INTEGRATIONS.md` |
| B · MOTIVE Context Gateway (remote MCP, bearer tokens, audit log) | **GREEN (local)** · **YELLOW (not yet added as a Claude connector; ChatGPT needs OAuth 2.1 + org verification)** | `POST /api/mcp` (initialize / tools/list / tools/call: search_my_archive, get_my_taste_context, explain_cultural_connection, get_my_experiences), tokens `mtv_…` hashed, every call logged; e2e: tools/call ≥ 1 result + log row, bad/revoked token → 401 |
| C · M3 background enrichment (persistent queue: pending flag + after() + cron + client pull), save-first capture | **GREEN (local)** · **YELLOW (prod cron cadence)** | `src/lib/enrich.ts`, `/api/cron/enrich`, `vercel.json` (every 6 h; Hobby plan runs crons once a day), capture modal 1.5 s race → provisional save → identified in background |
| C · One-tap impressions | **GREEN** | `/api/impressions`, `lib/impressions.ts` (taste signals `impression:<facet>`), chips in the detail panel; GATE K (tap persists, survives reload, toggles off) |
| C · M4 Daily MOTIVE | **GREEN** | see A · Home |
| Regression | **GREEN** | unit 66/66 (9 files); Playwright 32 tests: 31 passed in the full run, `import.spec` enrichment failed once on MusicBrainz result ranking and passed on rerun (candidate pool widened 5 → 8 afterwards); suites: gates 6, Gate 4 LLM 3, mobile 4, UI A–K 14, import 2, connect 4 |
| Production | **GREEN** | Deployed `3c9af81` + `7a64d8c` (clean build): v3 stylesheet live (`--accent:#e54835`), Korean landing, `/samples/*.webp` served, `/api/mcp` and `/api/cron/enrich` answer 401 without credentials, migration 0002 applied (Neon lists connected_account / ai_access_token / ai_access_log; migrations 1–3), prod smoke 1/1 (register 3.6 s, upload 1.0 s, board 0.69 s). Secrets `MOTIVE_TOKEN_KEY`, `CRON_SECRET`, `MOTIVE_PUBLIC_ORIGIN` set in Vercel (values never shown). First deploy was refused: Hobby plan allows one cron per day → schedule changed to 03:00 KST daily. |

## COMPLETED (this phase)
- Tokens v3, type scale (`.t-hero`, `.eyebrow`, `.chip`), rule-accent; all shell/view/capture/panel/board/graph/discover/studio/settings strings in Korean with English copy, not translations.
- Sample world: 15 curated items (film poster, jazz portrait, ukiyo-e, De Stijl, documentary photo, 북촌, 성산일출봉, Ryōan-ji, Barbican, Leica, Olivetti, 김치, a quote, a note, a lived morning) with licence credits.
- Gallery/cards: feature spans, hover quick-save to board, coverless cards as big type on tinted fields, quote cards with accent rule, "identifying…" badge and 4 s polling while items are pending.
- Constellation image nodes; board cards on white with deeper shadow; Insights opens with a cover mosaic and "growing lately".
- Daily MOTIVE: new today (fresh relation), loved a while ago (≥ 21 days, not seen in 30), common thread (shared attribute/maker/similarity with evidence), to try (open recommendation or a place/food/film/music never experienced); skips what was seen/skipped; empty when the archive has < 3 items.
- M3: `attributes.enrichment = "pending"` is the durable queue; workers: after() on save, `/api/cron/enrich` (CRON_SECRET), client pull from Gallery/Import; coverless catalogue items are promoted to the queue so older archives gain real media; capture saves provisionally after 1.5 s and resolves the raw input across all providers in the background (kind can change: object → film/album).
- Engineering safety found and fixed: a concurrent `pnpm add` (sub-agent) and `pnpm exec` (lead) wiped `node_modules/bcryptjs`; reinstalled, noted in memory (one pnpm at a time).

## REA EVIDENCE
- Reused: Pinterest grid / Cosmos blur-up (`research/rea/visual-discovery`), tldraw / Excalidraw (canvas), Cytoscape / Sigma (graph), Squoosh share target. No new capture this phase: the changes are compositional (spans, image nodes, chips) on mechanisms already observed; official API work used provider documentation and permission structure, not reverse engineering (directive §19).

## VERIFIED / UNVERIFIED / RISKS / DECISION / NEXT STEPS
**VERIFIED**: every GREEN row above has a test that ran on 2026-10-17 on the local PGlite stack after the last change, or a screenshot from that build. Track B tests were run twice: by the sub-agent on a mirrored tree (port 3132) and by the lead on the main server (port 3131) after restart with migration 0002.

**UNVERIFIED**
- Real OAuth providers end-to-end (no credentials in this environment): everything after "실제 인증 테스트" in `docs/INTEGRATIONS.md`.
- Claude custom connector against the production URL (needs the owner to add it in Claude with a token from `/w/connect`).
- Production cron cadence: `vercel.json` asks for every 6 h; on the Hobby plan Vercel runs crons once a day. Pending items are also pulled by the client and by `after()` on save, so nothing depends on the cron alone.
- Visual quality by real users (Gate 6 still not run); Korean copy reviewed by one author only.
- Retention/purge jobs required by Spotify (delete on disconnect within 5 days, temporary cover caching), YouTube (30-day refresh/expiry, delete within 7 days of disconnect) are **not built** — they must exist before those providers go live.

**RISKS**
- Pinterest Developer Guidelines forbid storing API data: the built adapter must not be enabled for users without an express-permission review or a live-read redesign.
- Concurrency: one cover-cache limiter (4 at a time) was added; a 500-track sync still takes minutes of background work and depends on function lifetime.
- Two engineers (lead + sub-agent) in one checkout: a concurrent `pnpm` once pruned `node_modules`; rule recorded (one pnpm at a time, no package installs from mirrors).

**DECISION**: **CONTINUE** on Track A/C (ship v3 to production now); Track B **NEEDS USER AUTHORIZATION** for every real provider (app registrations, credentials in Vercel, Apple Developer Program fee) and a **product decision on Pinterest** (storage is not allowed by its guidelines).

**NEXT STEPS**
1. Owner: set up one provider end-to-end (Spotify dev mode is the cheapest: app + 5 allow-listed users + Premium) and add the Claude connector; then the integration stages can move past 실제 인증 테스트.
2. Build the retention/purge jobs (per-provider deletion on disconnect, 30-day refresh for YouTube) before enabling any real sync.
3. Gate 6: three real first sessions on the Korean UI with the sample world; measure time-to-first-capture and whether Daily MOTIVE brings people back.
4. Gemma 4 evaluation once a model download is approved (M6).


---

# (archived) rev. 5 · 2026-10-16 — vision alignment + Import v1

## CURRENT STATUS
| Item | Verdict | Evidence |
|---|---|---|
| Vision audit, gap analysis, architecture alignment, integration feasibility, roadmap | **GREEN (delivered)** | `docs/VISION-ALIGNMENT.md` — capability matrix with test evidence per row; integrations classified from official pages fetched 2026-10-16 (Spotify quota modes, Google Photos blog, Letterboxd import format, Claude connectors, Ollama gemma4) plus community sources where official pages were not reachable |
| Import v1 — user export files (bookmarks, Letterboxd, Spotify data package, plain list) | **GREEN (technically works)** · **YELLOW (user value unmeasured)** | `parsers.test.ts` 10/10; `e2e/import.spec.ts` 2/2; `/w/import` page with per-job progress, notes, failures and an "Identify now" loop |
| OAuth imports (Spotify, Apple Music, Pinterest, YouTube, Google Photos, Instagram) | **RED / YELLOW per provider** | Spotify dev mode ≤ 5 users + owner Premium, extended needs ≥ 250k MAU; Pinterest manual review; YouTube sensitive-scope verification; Google Photos picker only; Instagram saved posts not exposed — see Step 4 table |
| Gemma 4 evaluation (§11) | **YELLOW — not started** | No gemma4 model installed (llama3.1, dolphin3, exaone3.5, nomic-embed-text only); tags e2b 4.6–7.5 GB … 31b 19–20 GB; needs a download approval before Gate 4 runs |
| Regression | **GREEN** | unit 40/40; Playwright 25/25 (gates 6, Gate 4 LLM 3, mobile 4, UI 10, import 2) on the local PGlite stack after the last change; one phone-tile overflow found and fixed (long note titles now wrap) |
| Production | **GREEN** | Deployed `b33f502` (+ button fix); migration `0001` applied by the runtime migrator on the first cold start (Neon now lists `import_job`, migration id 2); prod smoke 1/1 (register 3.6 s, upload 1.0 s, webp 0.28 s, board 0.65 s, restore 0.38 s). One smoke run during the switchover failed with "Failed to find Server Action" (old page, new deployment) — transient, not a defect. |

## COMPLETED (this phase)
- `docs/VISION-ALIGNMENT.md`: Steps 1–5 of the directive (verified capability matrix, gaps, reuse/extend/replace decisions, official integration feasibility table with classifications, dependency-aware roadmap M0–M9 with fail-fast rows).
- Import pipeline: `import_job` table (migration `0001`), parsers (`src/lib/import/parsers.ts`, pure), ZIP handling via `fflate`, resumable job slices (45 s budget, `after()` + stale-job resume on poll), deduplication by external id (spotify/letterboxd/url/tmdb/imdb) then by kind + title (+ year), provenance `import:<source>` on sources and `importJobId` on entities, enrichment in batches of ≤ 25 through MusicBrainz / TMDB-or-Wikidata / OpenGraph that merges only when titles agree (Dice ≥ 0.8, score ≥ 0.85) and then caches the cover.
- UI: `/w/import` (four sources, honest "not available yet (and why)" list, job list with progress, Identify loop), links from Home ("Bring what you already have"), Settings and Studio.

## REA EVIDENCE
- No new REA capture: import parsing follows published file formats (Letterboxd import page fetched; Spotify "Understanding my data" page fetched; Netscape bookmark format is a de-facto standard). Spotify JSON field names come from community exports and are read defensively; documented as such in the parser header.

## VERIFIED
- Everything in the CURRENT STATUS table with a test or fetched page. Enrichment e2e hits the live MusicBrainz API (network) and the Cover Art Archive.

## UNVERIFIED
- Real exports from real users (sizes, encodings, edge cases); only synthetic fixtures were run.
- Spotify export field names beyond the shapes observed in community exports.
- Time-to-first-meaningful-archive (the M2a validation metric).
- Production behaviour of import on Vercel (function duration for 2,000-item files; slices are 45 s, well inside the 300 s default).

## RISKS
- Enrichment is rate-limited by MusicBrainz (1 req/s): 500 tracks ≈ 10 minutes of "Identify now"; the UI says so and resumes.
- OpenGraph enrichment of hundreds of bookmarks fetches hundreds of pages; same batch model, but slow sites fail individually and are marked.
- First production schema migration (additive `CREATE TABLE import_job`) runs on first request after deploy.

## DECISION
**CONTINUE**: M3 (background enrichment after save + one-tap impressions) and M4 (Daily MOTIVE) next; M6 (Gemma 4) as soon as a model download is approved.

## NEXT STEPS
1. Approve a Gemma 4 download (e4b ≈ 7 GB or 12b ≈ 8 GB) → Gate 4 with a second-model judge and Korean prompts.
2. Try one real export each (bookmarks, Letterboxd, Spotify) on the production account and record time-to-first-meaningful-archive.
3. M3: move catalogue lookups after the save response; add one-tap impressions.
4. M4: Daily MOTIVE row builder and Home section.

---

# (archived) rev. 4 · 2026-10-16 — UI/UX reconstruction

## CURRENT STATUS
| Gate | Verdict | Evidence |
|---|---|---|
| UI-A App shell | **GREEN** | `e2e/ui.spec.ts` GATE A: top bar, rail, four destinations, legacy redirects, Ctrl/⌘K capture |
| UI-B Gallery | **GREEN** | GATE B: masonry ≥ 3 columns, ≥ 4 card kinds, search narrows, detail panel, kind menu lists only present kinds |
| UI-C Board | **GREEN** | GATE C: add from archive, drag, persisted position after reload, undo returns to the saved position |
| UI-D Constellation | **GREEN** | GATE D: three layers in the legend, propose returns candidates, ≥ 2 edge layers with sourceKind on every edge |
| UI-E Insights | **GREEN** | GATE E: count matches `/api/entities`, no personality/score wording, model is labelled |
| UI-F Capture | **GREEN** | GATE F: note saved from the modal, failure shown, card appears, survives re-login |
| UI-G Responsive | **GREEN** | GATE G at 1440 / 1024 / 768 / 390: rail or bottom nav, no horizontal overflow on five screens + phone capture |
| UI-H Regression | **GREEN** | unit 30/30 · e2e 23/23 — gates G0–G5 6/6, Gate 4 LLM 3/3, mobile 4/4, UI A–G 10/10 (GATE 5 ported to the v2 capture modal and re-run alone after the suite) (same server, sequential) |
| Interpretation model | **YELLOW** | No hosted key; the user chose the best local model (llama3.1 8B via Ollama). Pipeline and labelling are honest; wording quality remains modest (`docs/GATE4-LLM-EVAL.md`). |
| Cover cache | **GREEN** (local + production) | `cover-cache.test.ts` 7/7; GATE B: saved track → local webp in 30 s poll, card src `/api/files/…`; eval archive backfill: 84 scanned, 8 cached, 0 failed, 4.3 s; second run 0 cached (idempotent); production check: saved track → Blob-served webp in 3.7 s |
| Production | **GREEN** | https://motive-blue.vercel.app — `e2e/prod-smoke.spec.ts` 1/1 after a forced redeploy: register 2.7 s, Blob upload 0.83 s, webp served 0.31 s, board load 0.47 s, reload restore 0.37 s. The first deploy served the v1 stylesheet from Vercel's restored build cache (no `--topbar`, board collapsed to 108 px); `vercel deploy --prod --force` rebuilt it. |

## COMPLETED (this phase)
- Cover cache: remote covers copied into the archive after each save (`lib/media/cover-cache.ts`, `POST /api/covers`, Settings button); gallery cards no longer wait on Cover Art Archive / Wikimedia / og:image hosts.
- New IA: Home · My World (Gallery / Board / Constellation / Insights on one URL) · Discover · Studio, global Capture (modal, phone screen, share target). Legacy routes redirect with their parameters.
- App shell with top bar, collapsible rail, right detail panel; Swiss type scale on Inter + Pretendard with Newsreader reserved for quotes/notes; tokens in `globals.css` (`docs/DESIGN-SYSTEM.md`).
- Typed media cards in a JS masonry (Pinterest/Cosmos REA), sample world for empty archives, honest Studio, Home as "what you kept lately", Insights opening with a sentence.
- Bug found by the regression and fixed: the `same_era` rule produced every same-decade pair (3,135 rows in a 248-item archive), `listRelations` returned an unordered 5,000-row slice, and propose inserted one row at a time (5.4 s). Now ≤ 6 era partners per item (other domains first), relations newest first, existing pairs skipped, chunked insert — propose 0.46 s on the same archive.
- Fonts: `next/font` variables on `<html>`, font stacks defined on `:root` as plain variables (the `@theme inline` block is not readable at runtime), custom classes in `@layer components` so utilities override them.
- Tests: `e2e/ui.spec.ts` (gates A–G), `scripts/screenshots.ts`; `gates/perf/prod-smoke` moved to the `/api/canvas` default board.
- Docs: `DESIGN-SYSTEM.md`, `UI-RECONSTRUCTION.md`, `GATES.md` (UI-A…H), screenshots (21 files).

## REA EVIDENCE
- New: `research/rea/visual-discovery/masonry-and-media-cards.md` — Pinterest search grid (`ev_03c9bb2a…`), Cosmos blur-up/CDN (`ev_316038e3…`), captured with `capture_browser_scenario` / `analyze_javascript_application`.
- Reused: tldraw / Excalidraw (canvas), Cytoscape / Sigma (graph), Are.na (archive), Squoosh (share target).
- Not observed, stated as such: VSCO (Cloudflare block), mymind (login-only), Obsidian / Logseq / Figma / Miro (no local installs).

## VERIFIED
Every row above links to an executed Playwright test on the local PGlite stack with the gate-tester account, run after the last code change. Screenshots in `docs/screenshots/` come from the same build. Browser-computed fonts checked: body = Inter, quotes = Newsreader.

## UNVERIFIED
- Production behaviour of the new UI beyond the smoke test (register → upload → board → restore → delete); nine throwaway `*@motive.local` accounts (smoke, diag, covercheck) remain in the production database because the smoke test deletes its entity but not its account; deleting them needs the owner's approval.
- Real-device share sheet, HEIC, touch gestures on Board/Constellation at phone size.
- Whether the sample world and Home actually make a first session feel like "a life that feels like yours" (Gate 6 user sessions not run).
- Interpretation quality with a stronger model.

## RISKS
- Interpretation copy from an 8B model can read as generic; the UI labels model and evidence, but the view's value depends on the model the user eventually chooses.
- Covers are now cached; a provider that refuses the server-side fetch (rate limit, hotlink policy) leaves that item on its remote URL until a retry.
- The gate-tester workspace keeps growing with every run; tests now tolerate it, but a periodic reset keeps timings representative.

## DECISION
**SHIP** the reconstruction to production as the new baseline; keep Studio honest (no fake tools) until each tool has its own REA-backed implementation.

## NEXT STEPS
1. Gate 6: three real first sessions on the production URL (phone and desktop), notes in `docs/UX-REVIEW.md`.
2. Run the cover backfill on the production account once (Settings → Cache covers now) and watch Blob usage.
3. Collections UI inside Gallery; Korean UI strings.
4. Re-run Gate 4 with a hosted model when a key exists.

---

# (archived) rev. 3 · 2026-10-16 — post-MVP stabilization

## CURRENT STATUS
| Priority | Verdict | Evidence |
|---|---|---|
| 1 Local/production separation | **GREEN** | `web/.env.development.local` forces `MOTIVE_DB=pglite`, `STORAGE_DRIVER=fs`; `/api/status` reports the driver actually bound; production holds only the owner's account + throwaway smoke accounts |
| 2 Production end-to-end | **GREEN** | `e2e/prod-smoke.spec.ts` on https://motive-blue.vercel.app: register 1.1 s, Blob upload 0.54 s, webp served 0.27 s, canvas drag/zoom, reload restore, delete — 6.3 s total |
| 3 Interpretation re-evaluation | **RED for 8B local models, pipeline GREEN** | No hosted key available (user decision). Compared llama3.1 / dolphin3 / exaone3.5 on the eval archive (`docs/GATE4-LLM-EVAL.md`, Pass 5): exaone cannot load, dolphin3 games the general-knowledge escape, llama3.1 is the only usable one. Grounding hardened twice. |
| 4 Performance | **GREEN** (canvas) / **YELLOW** (graph ≥ 400 nodes) | `docs/PERFORMANCE.md`: 1,000 objects load 233 ms, pan p95 31.7 ms all-visible, 17.8 ms culled; graph 400 nodes blocks 4.1 s in cose layout |
| 5 Mobile capture | **GREEN (emulated)** / YELLOW on real devices | PWA manifest + share target + `/m/capture` + bottom nav; `e2e/mobile-capture.spec.ts` 4/4 (Pixel 7 emulation); REA evidence `research/rea/pwa-share-target/` |
| 6 UX evaluation | **GREEN for this pass**, meaning still unproven | `docs/UX-REVIEW.md`: Dashboard → Reflect, archive → masonry wall, phone shell; full reconstruction directive received and starts next |

## COMPLETED (this phase)
- Environment: explicit local switches, driver diagnostics, Playwright config that excludes perf/prod specs from the default run.
- Production: smoke spec; Blob adapter verified on the live site.
- Gate 4: `?model=` override, `scripts/gate4-compare.ts`, schema normalisation for small models, grounding rule: ≥ 1 data-grounded note, no title/id quotes.
- Performance: `e2e/perf.spec.ts`; two fixes (memoised canvas cards, centre-anchored reset zoom).
- Mobile: manifest, icons, share-target route, capture screen, bottom nav, login `?next=`.
- UX: Reflect page, masonry archive, phone shell; docs `MOBILE-CAPTURE.md`, `UX-REVIEW.md`, `PERFORMANCE.md`.
- Tests: unit 23/23; default e2e 13/13 (gates, Gate 4 LLM, mobile); perf 5/5; prod smoke 1/1.

## REA EVIDENCE
- New: `research/rea/pwa-share-target/web-share-target-manifest.md` (`ev_9d797db4…`, Squoosh manifest, sha256 `34d556b9…`).
- Reused: tldraw / Excalidraw / Are.na / Cytoscape / Sigma documents from Phase 1.

## VERIFIED
See the table above; every row links to an executed test or captured evidence. Important correction: earlier claims that the gate suite ran on Neon were wrong (status endpoint re-read the env while the connection stayed PGlite); the only PostgreSQL verification is the production smoke test, which is real.

## UNVERIFIED
- Real-device share sheet (Android/iOS) and HEIC uploads.
- Interpretation quality with a frontier model (no key).
- Memoised-drag re-measurement at 1,000 objects; graph progressive expansion (planned in the reconstruction).
- Whether the archive-first framing earns return visits (Gate 6).

## RISKS
- Product: interpretation stays modest with local 8B models; must not be oversold.
- Ops: a cached Vercel build can ship a stale Tailwind CSS chunk after large `globals.css` changes; verify the live stylesheet (or deploy with `--force`) whenever tokens change.
- Ops: `vercel env pull` always rewrites `.env.local` with production credentials; the development override file must stay in place.
- Performance: cose layout at scale; the Constellation redesign must adopt focus-first expansion.

## DECISION
**CONTINUE** into the UI/UX reconstruction directive with the existing data model, tests and production deployment as the regression baseline.

## NEXT STEPS
1. UI/UX reconstruction (Phases 0–7 of the new directive) with gates A–H.
2. Real-device mobile verification on the production URL.
3. Gate 6 user sessions after the reconstruction.
