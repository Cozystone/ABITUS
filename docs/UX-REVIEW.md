# UX review — "SaaS dashboard" vs. "a personal world" (priority 6)

Method: walked every view at phone (375×812) and desktop widths on the local build with the 16-item evaluation archive, then changed what contradicted the design direction (Personal Museum · Cultural Research Laboratory · Living Self-Discovery Dashboard; editorial, archival, content as protagonist).

## What technically worked but read wrong

| View | Finding | Change |
|---|---|---|
| Dashboard | Three KPI tiles (archive count, connection counts, weekly bar chart) made the first screen look like an analytics product. The numbers were correct and useless to a person. | Renamed to **Reflect**. Opens with a sentence about what you keep, a strip of what you kept lately, then interpretations, then "Lived" (experiences) and "Threads" (open candidates). Counts survive as one quiet paragraph; the weekly chart became "active in N of the last M weeks". Nothing was removed functionally. |
| Archive | Uniform fixed-height cards cropped every image to the same box; a row of 16 filter chips sat above the content; the title was "Archive". | Masonry columns with natural image ratios (`EntityCard flow`), title "What you keep", filters as quiet text showing only kinds that exist, search moved right. The wall of things is the first thing you see. |
| Mobile | Desktop header nav wrapped onto two lines; the capture bar ate a third of the phone screen; no way to reach capture quickly. | Header nav and capture bar hidden below `md`; bottom tab bar with a central **+** to `/m/capture`; capture screen with four tiles. |
| Navigation labels | "Dashboard" | "Reflect" (desktop), "Links" for Connections on the phone bar. |
| Empty states | Generic "Nothing here yet" | Copy that tells the user what to do and, on phones, a direct **Capture something** button. |

## What was already right and kept
- Serif display type, paper palette, no gradients, no badges or scores.
- Entity page as an editorial sheet with provenance block and three relation layers.
- Canvas with user placement never overwritten; arrangement is a proposal.
- Every AI statement labelled with provider/model and cited.

## Open UX questions for real users (Gate 6)
1. Does "What you keep" read as *mine* or as a feed? (Watch for people scrolling vs. arranging.)
2. Do people understand "Reflect" without explanation, or do they expect "Insights"?
3. On a phone, is the share sheet the dominant capture path, or the in-app camera?
4. Are the three relation layers (world / personal / interpretation) meaningful, or should the graph default to the personal layer only?

Technically working ≠ meaningful: this review changed presentation only; whether the archive-first framing produces return visits is a Gate 6 question, not something a test can answer.
