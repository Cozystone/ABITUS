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
