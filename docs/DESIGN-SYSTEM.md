# MOTIVE Design System v2 — "A life that feels like yours."

Tagline: *Follow what moves you.* · Campaign: *Less scrolling. More living.* · Principle: *One archive. Multiple perspectives.*

## Phase 0 audit (what was wrong in v1)
- Navigation, search, kind select, capture input, upload button and a status line all lived in two stacked bars at the top; the main area started a third of the way down and was often empty.
- Sixteen kind filters were always visible. Cards were uniform boxes; music, film, quotes and places looked alike.
- Archive / Canvas / Connections / Dashboard were five unrelated pages; switching lost context.
- Serif display type everywhere made it read as an editorial admin tool; empty states were a grey box with a sentence.
- Capture was a long text field. No global capture action, no mobile-first shell (added late in the stabilization pass).

## Typography
- UI: **Inter** (Google Fonts via `next/font`, variable). Helvetica Now/Neue are not licensed here, so Inter stands in; the type system is Swiss: tight leading for display, generous for reading, no decorative weights.
- Korean: **Pretendard Variable** (OFL 1.1, `pretendard` npm package, self-hosted woff2 subset). Font stack: `Inter, Pretendard Variable, system-ui`.
- Editorial accent: **Newsreader** (serif) only inside quotes, notes and long descriptions.
- Scale (px / line-height): 12/16 · 13/18 · 14/20 · 16/24 · 18/26 · 22/28 · 28/34 · 36/40 · 48/52. Weights 400/500/600. Letter-spacing −0.01em above 22 px.

## Colour
| token | light | dark | use |
|---|---|---|---|
| `--bg` | #F6F4EF warm off-white | #141311 | page |
| `--surface` | #EFEBE3 soft ivory | #1C1B18 | cards, rails |
| `--surface-2` | #E6E1D6 | #262420 | hover, wells |
| `--ink` | #141311 near-black | #ECE8DF | text |
| `--ink-2` | #4B4942 charcoal | #B9B4A8 | secondary |
| `--ink-3` | #8B877B muted | #7C786D | labels |
| `--line` | #DCD7CC | #35322C | hairlines |
| `--accent` | #B5452B oxide red | #D8694C | one point colour: active, links, save |
| `--focus` | #2F4F8F | #7F9AD6 | keyboard focus ring |
Contrast: ink on bg 15.6:1, ink-2 8.6:1, ink-3 4.6:1 (AA for 14 px+), accent on bg 5.7:1. No gradients, no glass.

## Layout
- Spacing scale: 4 8 12 16 20 24 32 40 48 64 96. Radius: 6 (controls), 10 (cards), 14 (panels). Elevation: none for content; one soft shadow for floating panels/modals.
- Breakpoints: 390 (phone), 768 (tablet), 1024 (desktop), 1440 (wide).
- App shell: top bar 56 px (logo · global search · Capture · profile); left rail 220 px (collapsible to 64 px at < 1024, hidden below 768 → bottom tab bar); main fills the remaining width; right contextual panel 380 px slides in only when something is selected.
- Content density: gallery target column 260 px (±40), gutter 16; cards carry their natural ratio.

## Motion
- Durations 120 ms (state), 200 ms (panels), 300 ms (view transitions). Easing `cubic-bezier(.2,.8,.2,1)`. Everything under `@media (prefers-reduced-motion: reduce)` collapses to instant.
- Signals: card hover lift (2 px, shadow), panel slide-in from the right, saved toast, drag ghost, skeleton blocks while a view loads.

## Information architecture
```
/w/home                         Home — what is new in your archive
/w/world?view=gallery|board|constellation|insights   My World — one archive, four views
/w/discover                     Discover — adjacent / cross-domain / serendipity
/w/studio                       Studio — outputs (honest about what exists)
/w/entity/[id]                  full page for an item (also shown in the right panel)
/m/capture                      phone capture screen (PWA start URL)
Capture                         global action (top bar button, ⌘/Ctrl+K, bottom-bar +)
```
Legacy routes redirect: `/w/archive → /w/world?view=gallery`, `/w/canvas[/id] → /w/world?view=board[&canvas=id]`, `/w/graph → view=constellation`, `/w/dashboard → view=insights`. Data model unchanged.


---

# v3 (2026-10-17) — creative overhaul

**Why v3**: v2 solved the information architecture but still read as a careful, beige admin surface (directive PART 16 §0). v3 keeps the structure and changes what you see: contrast, rhythm, real media, Korean first.

## Colour
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F7F7F5` warm white | `#121212` | page |
| `--surface` / `--surface-2` | `#EFEFEC` / `#E4E4DF` | `#1B1B1A` / `#262625` | cards, inputs, tinted fields |
| `--ink` / `--ink-2` / `--ink-3` | `#171717` / `#4A4A48` / `#777775` | `#F2F2EF` / `#BDBDB8` / `#85857F` | text |
| `--accent` | `#E54835` vermilion | `#FF6A52` | active view, eyebrows, quote rule, primary hover, phone capture button |
| `--focus` | `#2457D6` | `#7FA0FF` | focus rings, personal-layer edges |
Accent appears on small surfaces only (dot, rule, chip, hover). Content colour comes from the media.

## Type
Inter (Latin) → Pretendard Variable (Hangul) in one stack; Newsreader only inside quotes and notes.
`.t-hero` clamp(40–84px)/0.98/-0.03em · `.t-display` clamp(32–46px)/1.05 · `.t-title` 24/30 · `.t-h` 17/24 · `.t-body` 15/22 · `.eyebrow` 11px uppercase accent · `.chip` 32px pill for one-tap choices.

## Rhythm
Masonry features wide images across two columns when the neighbouring columns are level (`Masonry.feature`), and every seventh image card when not — so a wall of portraits still breathes. Coverless cards show large type on a tinted field with the kind's colour and the initial as a watermark; quotes get a 3px accent rule and 22px serif italic.

## Korean first
`src/lib/i18n.ts` — keys with Korean and English copy written separately (not translations). Cookie `motive.locale` (`ko` default); toggle in the top bar and Settings. Tests set `en`; screenshots run in `ko`.

## Sample world (legal)
`public/samples/*.webp`, 15 items, re-encoded from Wikimedia Commons files that are public domain or CC (BY / BY-SA): Sunset Boulevard poster (PD), Miles Davis by Tom Palumbo (CC BY-SA 2.0), The Great Wave (PD), Mondrian Composition 10 (PD), Migrant Mother (PD), Barbican Centre (PD, Man vyi), Bukchon Hanok Village (CC BY-SA 3.0, Penmerahpenbiru), Ryōan-ji (CC BY-SA 3.0, Tedmoseby), 성산일출봉 (CC BY-SA 3.0, 螺钉), Leica M3 (CC BY-SA 3.0, Aconcagua), Olivetti Lettera 22 (CC BY 2.0, Paul Lowry), 김치 (CC BY-SA 2.0 KR, 국립국어원). Credits live in `attributes.credit` and show on hover. No third-party brand assets, no album covers of living catalogues in the sample world.

## Constellation
Image nodes (`node[cover]`) with the cover as background, size by degree; fact nodes stay dots; edge colours per layer (world grey, personal `--focus`, interpretation `--accent`).

## Home
Daily MOTIVE: up to four finite slots (new today · loved a while ago · common thread · to try) with one-tap feedback; deterministic per day; ends.


---

# v4 (2026-11-14) — "museum label, magazine cover"

Made with the frontend-design skill and a reference pass (public pages of Cosmos, Savee, Are.na, 29CM, MoMA, Pinterest, VSCO, mymind, Letterboxd, Kinfolk, captured with Playwright at 1440 px; nothing copied, screenshots not committed). The owner's note during the pass: keep the Apple-like calm, do not oversize type, aim between Pinterest and Apple Music.

**What the references do that v3 did not**
- Cosmos / Savee / Pinterest: media has no card chrome; the picture is the object, radius only.
- Are.na / MoMA: captions are small labels under the thing; containers and things look different.
- 29CM / Cosmos: navigation can be the headline; one tight grotesque carries the brand.
- Apple Music: bold titles around 30–40 px, never poster-sized inside the app.

**Decisions**
| Axis | v3 | v4 |
|---|---|---|
| Cards | every item in the same bordered box with a caption strip | frameless: image + label beneath; quotes and notes are white sheets; no box around pictures |
| Things without an image | gradient tint with a watermark letter | typographic cover: flat colour field per kind (`KIND_FIELDS`), title set large like a sleeve or jacket |
| Labels | small uppercase tracked labels, middle dots | sentence case, comma-separated, one grey; no uppercase anywhere |
| View switcher | tabs under a title | the four view names are the headline (`.t-view`, 22–34 px); current in ink, others grey |
| Home | stat sentence + four identical cards | date masthead, Daily MOTIVE as a cover story (one lead + short entries), sections separated by hairlines |
| Surfaces | beige cards on beige | paper `#F7F7F5` and white sheets (`--sheet`), hairline ring instead of borders |
| Buttons | 4 px rectangles | pills; the capture button is the only accent-filled control in the chrome |
| Display type | Inter 700 | Inter Tight 700 (closer to Helvetica Now Display) for display, Inter for text, Pretendard for Hangul |
| Evidence | raw JSON / machine strings | `humanizeEvidence()` sentences; relation labels have Korean copy |

**Type scale (after the owner's "not too big" note)**: `.t-hero` clamp(34–60 px), `.t-display` clamp(28–40 px), `.t-view` clamp(22–34 px), `.t-title` 22/28, `.t-h` 17/24, body 15/23, labels 12–13 px.

**Motion**: removed the hover lift on every card and the per-section fade-ins; kept only motion that answers an action (panel slide, menu fade, image blur-up while actually loading). A server-rendered image that finished before hydration no longer stays blurred.

## v4.1 (2026-11-14) — assistant bar, quieter wordmark, no sentences
- The assistant is a bar docked at the bottom of every workspace page (`components/assistant/AssistantBar.tsx`): a white pill, 680 px at most, over a fade of the page colour. Its conversation opens upward from the bar and stays across pages; Escape or a click outside folds it. There is no capture button in the top bar and no "+" tab on phones (the bar sits above the tab bar).
- Wordmark: 0.72 of the mark's size, semibold, tracking 0.14em, gap 0.42 of the mark. `public/brand/abitus-wordmark.svg` follows the same proportions.
- Copy: labels only. Removed slogans, sample-world sentences, view purposes, nav and legend hints, empty-state instructions and the onboarding steps. An empty state says "아직 없어요." or nothing.

## v5 — 홈 (2026-12-01)
- 날짜는 모바일 27px, 데스크톱 36px. 이름과 항목 수를 한 줄에 두어 첫 작품이 일찍 보이게 했다.
- 오늘의 대표 이미지는 원본 전체를 보여주고 바로 아래에 제목을 둔다. 선반의 이미지 높이는 156px로 맞추고 폭으로 비율을 살린다.
- 최근 항목은 작은 썸네일, 제목, 종류를 가진 목록으로 둔다. 커버가 없는 작품도 제목만으로 읽힌다.

### 갤러리와 발견
- 갤러리 첫 선반은 아카이브의 주제에서 찾은 사진·작품, 음악, 읽을거리다. 담기 전까지 보관함 개수에서 제외한다. 검색하거나 종류를 고르면 보관함에 집중한다.
- 영상은 16:9, 음반은 정사각형으로 둔다. 갤러리의 두 칸 강조는 사진과 작품에만 드물게 쓴다. 발견하기에서는 사진의 원래 비율과 글의 발췌문을 살린다.

### 홈 추천 벽
- 취향 추천을 홈 첫 화면으로 옮겼다. 모바일 2열, 데스크톱 최대 4열이며 사진·음반·책의 원래 비율이 배치를 정한다. 데스크톱에서 포인터나 키보드 포커스를 두면 제목과 출처가 보인다.
- 로고의 A는 굽은 획과 짧은 붉은 사선으로 그렸다. 앱 아이콘과 파비콘에도 같은 획을 쓴다.
