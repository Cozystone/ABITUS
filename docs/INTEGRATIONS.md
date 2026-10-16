# MOTIVE — Official API Integrations (Track B) — status, owner checklist, legal notes

Written 2026-10-17 against the working tree after commit `e6d8bea` (uncommitted Track B changes). Everything marked **done** points at a test that ran on this machine; everything after "실제 인증 테스트" for the real providers is **not done** because no credentials exist in this environment. Nothing in this document is a test result that was not actually observed.

## What was built

| Piece | Where |
|---|---|
| Connected-account tables (`connected_account`, `ai_access_token`, `ai_access_log`) | `web/src/lib/db/schema.ts` (appended), migration `web/drizzle/0002_flimsy_namorita.sql` |
| Token encryption at rest (AES-256-GCM, `MOTIVE_TOKEN_KEY`) | `web/src/lib/connect/crypto.ts` |
| PKCE S256 + state in an encrypted httpOnly cookie (10 min, path `/api/connect`) | `web/src/lib/connect/pkce.ts`, `oauth-cookie.ts` |
| Provider adapter contract + registry | `web/src/lib/connect/types.ts`, `registry.ts` |
| Adapters: spotify, youtube, googlephotos (Picker), pinterest, applemusic (MusicKit), mock | `web/src/lib/connect/providers/*.ts` |
| Account persistence, refresh, disconnect; sync into the import pipeline | `web/src/lib/connect/accounts.ts`, `sync.ts`, `web/src/lib/import/from-candidates.ts` |
| Routes | `GET /api/connect`, `GET /api/connect/[provider]/start`, `GET /api/connect/[provider]/callback`, `POST /api/connect/[provider]/sync`, `DELETE /api/connect/[provider]`, `POST /api/connect/googlephotos/picker`, `GET /api/connect/googlephotos/picker/[sessionId]`, `GET /api/connect/applemusic/developer-token`, `POST /api/connect/applemusic/token`, `GET /api/connect/mock/authorize`, `POST /api/connect/mock/token` |
| Page | `/w/connect` (`web/src/app/w/connect/page.tsx`, `web/src/components/connect/ConnectPanel.tsx`, `AiTokens.tsx`) |
| Context Gateway (remote MCP, bearer tokens, audit log) | `web/src/lib/mcp/{server,tools,auth}.ts`, `POST /api/mcp`, `GET/POST/DELETE /api/ai-tokens` |
| Tests | vitest `crypto.test.ts`, `pkce.test.ts`, `providers/adapters.test.ts`, `mcp/server.test.ts`; Playwright `web/e2e/connect.spec.ts` (4 tests, mock provider) |
| Manual check | `web/scripts/mcp-smoke.ts` |

Test results observed on 2026-10-17 (local, PGlite, `MOTIVE_MOCK_OAUTH=1`): `pnpm exec vitest run` 66/66 (9 files, 26 of them new); `MOTIVE_BASE_URL=http://localhost:3132 pnpm exec playwright test e2e/connect.spec.ts` 4/4; `scripts/mcp-smoke.ts` against the same server: initialize → tools/list (4 tools) → `search_my_archive` (5 results).

### Environment variables (exact names)

| Variable | Used by | Notes |
|---|---|---|
| `MOTIVE_TOKEN_KEY` | all providers | 32 bytes, base64 or hex (`openssl rand -base64 32`). **Required in production**; in development a derived key is used with a one-time warning. Changing it invalidates every stored token (users reconnect). |
| `MOTIVE_PUBLIC_ORIGIN` | OAuth redirect URIs | Optional. Default: the request's own origin (`x-forwarded-host`/`host`). Set to `https://motive-blue.vercel.app` in production so redirect URIs never depend on a preview host. |
| `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` | spotify | |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | youtube, googlephotos | one Google Cloud OAuth client serves both; each provider has its own redirect URI |
| `PINTEREST_CLIENT_ID`, `PINTEREST_CLIENT_SECRET` | pinterest | |
| `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_KEY_ID`, `APPLE_MUSIC_PRIVATE_KEY` | applemusic | the `.p8` PEM; newlines may be escaped as `\n` |
| `MOTIVE_MOCK_OAUTH=1` | mock | test only; never set in production |

Redirect URIs to register for every OAuth provider `<p>` ∈ {spotify, youtube, googlephotos, pinterest}:
`https://motive-blue.vercel.app/api/connect/<p>/callback` and `http://localhost:3131/api/connect/<p>/callback` (Spotify and Google accept `http://localhost` redirect URIs for development; Pinterest requires https — use the production URI or a tunnel).

### Acceptance stages (directive vocabulary)

Legend: ✅ done and observed · ⬜ not done · 🟡 partially / with restrictions · ⛔ blocked by policy.

| Stage | Spotify | YouTube | Google Photos | Pinterest | Apple Music | Mock | Claude (MCP) | ChatGPT (MCP) |
|---|---|---|---|---|---|---|---|---|
| 문서 확인 | ✅ Web API + Developer Terms fetched | ✅ Data API + Developer Policies fetched | ✅ Picker API + User Data Policy fetched | ✅ Developer Guidelines fetched (terms page body not retrievable) | 🟡 API shapes from the docs index; token page body not retrievable (see assumptions) | ✅ n/a | ✅ support.claude.com custom connectors (fetched for VISION-ALIGNMENT) | 🟡 OpenAI docs index only |
| 앱 등록 준비 | ⬜ owner | ⬜ owner (sensitive-scope verification) | ⬜ owner (same client as YouTube) | ⬜ owner (business account) | ⬜ owner (paid program) | ✅ n/a | ✅ none needed (token header) | ⬜ OAuth 2.1 server + org verification |
| OAuth 구현 | ✅ PKCE code flow, refresh | ✅ PKCE, offline refresh, revoke | ✅ PKCE + picker sessions | ✅ code flow (state only; no PKCE in v5 docs) | ✅ MusicKit JS + ES256 developer token (jose) | ✅ in-app fake server | ✅ bearer token auth | ⬜ |
| 실제 인증 테스트 | ⬜ no credentials | ⬜ | ⬜ | ⬜ | ⬜ | ✅ e2e (Allow + Deny + forged state) | ✅ e2e with the mock archive (401 on bad/revoked token) | ⬜ |
| 데이터 조회 성공 | ⬜ (normalisation unit-tested on fixture responses) | ⬜ (fixture) | ⬜ (fixture) | ⬜ (fixture) | ⬜ (fixture) | ✅ 6 items | ✅ 4 tools | ⬜ |
| 가져오기 성공 | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ✅ 6 entities, provenance `import:mock`, import job id returned | n/a (read-only) | ⬜ |
| 재동기화 성공 | ⬜ | ⬜ | n/a (picker sessions; picked ids deduped) | ⬜ | ⬜ | ✅ second sync: fetched 6, new 0 | n/a | ⬜ |
| 사용자 접근 가능 | 🟡 ≤ 5 allow-listed users in development mode | 🟡 test users only until verification | 🟡 same | 🟡 trial access, own account | 🟡 anyone with Apple Music, after the owner's program | ✅ local only | ✅ once the owner adds the connector (public URL exists) | ⬜ |
| 상용 배포 승인 | ⬜ extended quota needs ≥ 250k MAU org | ⬜ Google OAuth verification (+ brand verification) | ⬜ OAuth verification | ⛔ guidelines forbid storing API data (see legal notes) | ⬜ program membership + App Review not applicable to web, but terms acceptance | n/a | ✅ no review (custom connectors are user-added) | ⬜ directory review + org verification |

## Per-provider notes and the owner's to-do list

### Spotify (`spotify`)
- Built: authorize at `accounts.spotify.com/authorize` (PKCE S256, scopes `user-library-read playlist-read-private user-top-read user-follow-read`), token exchange with client secret, refresh, `/me`. Library read: `/me/tracks` (≤ 500), `/me/albums` (≤ 500), `/me/playlists` (first 10) + `/playlists/{id}/tracks` (≤ 200 each), `/me/top/artists`, `/me/following?type=artist`. Candidates: `music` / `album` / `artist`, `externalIds.spotify = uri`, `coverUrl = images[0].url`, world facts `performed_by` / `appears_on` / `created_by` / `has_genre`. Artists are emitted before albums and tracks so the facts link to real items.
- Development-mode limits (Spotify quota modes page, read for VISION-ALIGNMENT): at most **5 allow-listed users**, the app owner must hold **Premium**, and extended quota is granted only to organisations with a legal entity, a launched service and **≥ 250k MAU** (review up to six weeks). No token-revocation endpoint: the user removes the app at spotify.com/account/apps; MOTIVE deletes its tokens on disconnect.
- Owner: create the app at developer.spotify.com/dashboard, add both redirect URIs, add the tester accounts under "User management", set `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` in Vercel.

### YouTube (`youtube`)
- Built: Google OAuth (`access_type=offline`, `prompt=consent`, PKCE), scope `https://www.googleapis.com/auth/youtube.readonly`, refresh, revoke via `oauth2.googleapis.com/revoke`. Reads `playlists?mine=true` (first 10) and `playlistItems` for `LL` (liked videos; 404 when hidden → treated as empty) and each playlist (≤ 200 items each). Candidates: `video`, `externalIds.youtube = videoId`, `coverUrl = thumbnails.high.url`, `providerUrl = https://www.youtube.com/watch?v=…`, playlist name as tag. Deleted/private videos are skipped.
- Quota: **10,000 units/day** per project; `playlists.list` and `playlistItems.list` cost 1 unit per page, so one sync uses ~2 + 2 × playlists units (reported in `stats.quotaUnitsUsed`).
- `youtube.readonly` is a **sensitive scope**: until Google's OAuth verification (up to ~10 days, brand verification separate) only test users listed on the consent screen can authorise, and in "Testing" publishing status refresh tokens expire after 7 days.
- Owner: Google Cloud project → enable "YouTube Data API v3" → OAuth consent screen (external, add scopes, add test users) → OAuth client (Web application) with both redirect URIs → `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

### Google Photos (`googlephotos`) — Picker only
- Built: same Google client, scope `https://www.googleapis.com/auth/photospicker.mediaitems.readonly`. `POST /api/connect/googlephotos/picker` creates a session (`photospicker.googleapis.com/v1/sessions`) and returns `pickerUri`; the page opens it in a new tab and polls `GET /api/connect/googlephotos/picker/[sessionId]` (interval from `pollingConfig`). When `mediaItemsSet` is true the server lists `mediaItems?sessionId=…`, downloads each `baseUrl + "=d"` **with the Authorization header**, runs `storeImage`, writes a `source` row (`provider: import:googlephotos`, picker session id) and an `image` entity (`externalIds.googlephotos = mediaItem.id`, so re-picking the same photo is a duplicate), then deletes the session. Videos are skipped. **No library-wide read exists anywhere in the code** (`fetchLibrary` returns nothing; `POST …/sync` answers 400 for this provider).
- Owner: enable "Google Photos Picker API" on the same project, add the scope to the consent screen, add the `googlephotos` redirect URIs. The Picker scope is also subject to OAuth verification before public use.

### Pinterest (`pinterest`)
- Built: v5 code flow (`www.pinterest.com/oauth/`, scopes `boards:read,pins:read,user_accounts:read`, `state`; the v5 docs do not describe PKCE so none is sent), token exchange/refresh with Basic auth, `/v5/user_account`, `/v5/boards` (first 20) + `/v5/boards/{id}/pins` (≤ 200 each). Candidates: `url` when the pin has a link (`externalIds.url`), else `image`; `externalIds.pinterest = pin id`, `coverUrl` = the largest available `media.images` entry, board name as tag, `providerUrl = https://www.pinterest.com/pin/{id}/`.
- Trial access (from community/third-party reports, not an official page): **business account** required to register, ~**1,000 requests/day**, read scopes only; **Standard access** requires a review with a demo video. The official "set up app" page returned 404 when fetched, so these numbers are **assumed**.
- Owner: convert/create a business account, register the app at developers.pinterest.com (https redirect URI only), request trial access, set `PINTEREST_CLIENT_ID` / `PINTEREST_CLIENT_SECRET`. **Read the legal note below before enabling this in production.**

### Apple Music (`applemusic`)
- Built: `GET /api/connect/applemusic/developer-token` signs an **ES256 JWT** (`iss = Team ID`, `kid = Key ID`, 12 h) with `jose` (added to `package.json`). The page loads MusicKit JS from `https://js-cdn.music.apple.com/musickit/v3/musickit.js` at click time (not bundled), calls `MusicKit.configure({ developerToken, app })` then `authorize()`, and POSTs the Music User Token to `/api/connect/applemusic/token`, which validates it with one `GET /v1/me/storefront` call and stores it encrypted with a 180-day expiry. Sync reads `/v1/me/library/{songs,albums,artists,playlists}` (+ playlist tracks) with both tokens; candidates carry `externalIds.applemusic = id` (and `applemusic_catalog` when present), artwork URL with `{w}x{h}` → `600x600`.
- Limits: the Music User Token **expires after about six months** and cannot be refreshed server-side; the card then shows "만료됨 · 다시 연결 필요" and the user authorises again. A **paid Apple Developer Program membership** is required to create the MusicKit key (assumed: the "Create a media identifier and private key" help page only states the Account Holder/Admin role, but that portal is only available to program members).
- Owner: Certificates, Identifiers & Profiles → Identifiers → Media IDs → register, create a key with MusicKit enabled, download the `.p8`, set `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_KEY_ID`, `APPLE_MUSIC_PRIVATE_KEY`.

### Mock (`mock`)
- Only registered when `MOTIVE_MOCK_OAUTH=1`. `/api/connect/mock/authorize` renders a consent page with **Allow** / **Deny**; the code is a keyed, signed value carrying the PKCE challenge, and `/api/connect/mock/token` verifies `code_verifier` like a real server. `fetchLibrary` returns 6 fixed items (artist, album, 2 tracks, video, image; data-URL covers so no network is touched). All nine stages are done locally through `e2e/connect.spec.ts`.

### Instagram saved posts, ChatGPT memory
- Listed on the page as **지원 안 됨** with the reason: Instagram has no official API for saved posts (Basic Display API ended 2024-12-04); ChatGPT memory has no API. Both remain file-export paths (`/w/import`, parsers planned).

## Context Gateway (remote MCP) for Claude and ChatGPT

- Endpoint: `POST https://motive-blue.vercel.app/api/mcp` (Streamable HTTP, JSON responses; `GET` → 405). Methods: `initialize` (protocol 2025-06-18 / 2025-03-26 / 2024-11-05), `notifications/initialized`, `ping`, `tools/list`, `tools/call`. Legacy JSON-RPC batches are still accepted.
- Auth: `Authorization: Bearer mtv_…` — tokens live in `ai_access_token` as sha256 hashes, scopes default `["read"]`, the raw value is shown once on `/w/connect`. Every `tools/call` writes an `ai_access_log` row (tool, argument summary, result count; `-1` for a failed call). `GET /api/ai-tokens?logs=1` lists the latest rows.
- Tools (all read-only; entities with `privacy = excluded_from_ai` are removed everywhere, including as relation endpoints and experience links): `search_my_archive(query, kind?, limit?)`, `get_my_taste_context(limit?)` (kinds, recurring tags, makers from accepted relations, genres, decades, recent items — facts only), `explain_cultural_connection(entityIdA, entityIdB)` (direct relations with layer/sourceKind/evidence + shared neighbours one hop away), `get_my_experiences(limit?)`.
- **Claude**: custom connectors (Free: 1 connector; Pro/Max/Team/Enterprise) accept a remote MCP URL plus fixed request headers, so this works today. Steps for the owner/user: `/w/connect` → "토큰 만들기" → copy the value → Claude → Settings → Connectors → *Add custom connector* → URL `https://motive-blue.vercel.app/api/mcp` → Advanced → header `Authorization: Bearer <token>` → enable the connector in a chat. Not yet done in this environment: the public deployment must include migration 0002 and `MOTIVE_TOKEN_KEY` first, and the connector must be added by a person in Claude's UI.
- **ChatGPT**: apps/plugins built on remote MCP need **OAuth 2.1** (authorization server with dynamic client registration) and **organisation verification** before directory listing; the fixed-token scheme is not accepted. Marked "준비 중 (OAuth 필요)" on the page; not usable yet.

## Legal / licensing notes (what was verified vs assumed)

| Provider | Verified from the official page (fetched 2026-10-17) | Assumed / not retrievable | Consequence for MOTIVE |
|---|---|---|---|
| **Spotify** Developer Terms (`developer.spotify.com/terms`) | §IV.3.1 "Do not store Spotify Content indefinitely"; §IV.3.2 no local caching except what is strictly necessary for performance (temporary caching of metadata and **cover art** is the permitted case); §IV.2.2 cover art may be resized, otherwise not modified; §IV.2.1 no training or ingesting Spotify Content into an ML/AI model; §V.8 delete Spotify personal data when the user disconnects (Appendix A: within 5 days); §IV.4.1 no scraping; §IX.7 no implied endorsement | Branding Guidelines / Developer Policy (attribution and link-back specifics) not fetched | The cover cache stores album art as webp variants indefinitely: this is **more than "temporary caching"** and must be reviewed before launch (options: keep only the Spotify URL, or expire cached Spotify covers). On disconnect MOTIVE deletes the tokens but keeps the imported items; §V.8 requires deleting Spotify personal data, which arguably includes the library listing — a "delete imported Spotify items" step on disconnect should be added. The MCP gateway exposes titles/artists to an external AI: §IV.2.1 forbids *training/ingesting into a model*; serving a user's own data to an assistant at the user's request is not the same thing but is untested legal ground — flag for review. |
| **YouTube** API Services Developer Policies (`developers.google.com/youtube/terms/developer-policies`) | §III.E.4.c Authorized Data other than analytics must be **deleted or refreshed after 30 calendar days**; §III.E.4.b non-authorized data not beyond 30 days; §III.E.1.a no storing of audiovisual content without written approval; §III.F.2.a pages showing YouTube content **including thumbnails** must make clear YouTube is the source (brand features per Branding Guidelines); §III.I.4 do not remove/alter links; §III.D.2.c.i on in-app revoke: revoke the token and **delete all Authorized Data within 7 days**; §III.D.2.c.ii on revoke from Google settings: delete within 30 days (check token validity periodically); §III.E.4.g user deletion requests within 7 days | Branding Guidelines not fetched | Imported video items (title, channel, thumbnail URL and the cached thumbnail) are Authorized Data: they must be **refreshed or deleted every 30 days** and **deleted within 7 days of disconnect**. Neither exists yet — a scheduled refresh/expiry job and a disconnect-time purge are required before production. Cards must show a YouTube source mark. |
| **Google Photos** API User Data and Developer Policy (`developers.google.com/photos/support/api-policy`) | Broad library access is not allowed; limited-content use cases must use the **Picker API**; data may be used only for the approved, user-facing use case; no ads, no ML training (except a per-user personalised model within the use case); OAuth tokens and user data **encrypted at rest and in transit**; in-app disclosure immediately before the consent request with affirmative consent; help documentation on managing/deleting data | No explicit storage-duration cap stated for picked items | MOTIVE stores only items the user picked, tokens are encrypted (`MOTIVE_TOKEN_KEY`). Still needed: a consent disclosure on the card before the Google redirect and a help page on deleting imported photos. |
| **Pinterest** Developer Guidelines (`policy.pinterest.com/en/developer-guidelines`) | "The basics": you **may not store any information accessed through the API** (exception: your own campaign analytics) — call the API each time instead; "Publishing content": Pins must link back to Pinterest and the source must be clear; no obscuring/filtering Pins, no new content derived from Pins; no AI/ML training on Pinterest Materials; no scraping; privacy policy required for API access | Developer & API Terms body not retrievable; trial/standard access numbers are from third-party reports | **A stored import of pins conflicts with the guidelines as written.** The adapter exists so the data path can be demonstrated, but enabling `pinterest` in production needs either express written permission from Pinterest or a redesign that reads live (no entity rows). Marked ⛔ above. |
| **Apple Music** API | API shapes and `{w}x{h}` artwork URL template from the API documentation index; developer-token mechanism (ES256, `iss`/`iat`/`exp`, `kid`) is public MusicKit guidance | The "Generating Developer Tokens" page body was not retrievable; the ~6-month user-token lifetime and the paid-membership requirement are from MusicKit guides, not from a fetched Apple page; Apple Media Services terms (artwork display rules) not fetched | Treat artwork as display-only from Apple's CDN (the cover cache would store it — same review as Spotify). Verify the terms before launch. |
| **Claude custom connectors** (support.claude.com, fetched during VISION-ALIGNMENT) | Remote MCP servers can be added by users; OAuth or custom headers for credentials; server must be publicly reachable | Current plan limits (Free: 1 connector) may change | Usable as built. |
| **ChatGPT** apps | OpenAI developer docs index only | OAuth 2.1 + org verification requirement from third-party guides | Not usable yet. |

Cross-cutting items to decide before any real provider goes live: (1) cover-cache retention for third-party artwork (Spotify "temporary", YouTube 30 days); (2) a disconnect-time purge of imported items per provider (Spotify 5 days, YouTube 7 days); (3) a 30-day refresh job for YouTube items; (4) Pinterest storage permission. None of these are implemented in this track.

## Follow-ups noticed while testing

- `saveCandidate` schedules a cover download for every imported item with a remote `coverUrl` (`after()`); a 500-track Spotify sync would start hundreds of concurrent downloads after a slice. The cover cache needs a concurrency limit before real syncs (the same mechanism, with unresolvable hosts, saturated Node's DNS thread pool during the mock test and delayed unrelated requests — fixed for the mock by using data-URL covers).
- Next 16 allows one `next dev` per directory; the Track B e2e run used a mirrored copy of the tree on port 3132 (see the final report). Never run `pnpm` inside such a mirror.
