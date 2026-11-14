# The ABITUS engine — a mirror, not a feed

The owner's requirement (2026-11-14): the algorithm must never lead the person. Feeds like Instagram or TikTok end up shaping what people think; ABITUS must always project the person's own state and taste, and show the sides they have not seen. This file is the charter; the code and tests enforce it.

## What may enter
1. What the person kept (their archive).
2. What the person said: likes, dislikes, one-tap impressions, lived notes, accepted and rejected connections.
3. Verifiable facts about those things (makers, genres, places, years).

## What may never enter
Time on screen, scroll depth, click-through, popularity, other people's behaviour, recency of engagement, or any objective tuned to bring the person back. `Signal` in `web/src/lib/engine/mirror.ts` is the whole input vocabulary; a test shows that being looked at 500 times changes nothing in the portrait.

## Two parts

### Resonance — what something brings to mind (`lib/engine/resonance.ts`)
A random walk with restart over the person's own graph: the things they kept, the facts around them and the words they carry. Activation starts at the seeds (a query's hits, or what was just kept), flows along edges and keeps returning to the seeds; where it settles is what the seeds bring to mind.
- The person's own links weigh 1.6, catalogue facts 1, accepted interpretations 1.3, unreviewed guesses 0.25, rejected 0.
- A word shared by few things is a strong thread; one shared by many passes almost nothing (inverse frequency).
- Weights are absolute up to 1: a thing whose only way out is a weak guess passes only that much on.
- Facts and words carry activation but are not results. There is no global node and no popularity prior.

### Mirror — how it is shown (`lib/engine/mirror.ts`)
- The portrait is the person's own mix (kinds, words, decades); statements move it more than keeping does.
- Results are distributed across kinds the way the person's archive is, so a flood of one kind cannot pull the result away from them (tested with 200 extra candidates of one kind).
- A kind the person has never kept gets no mirror slot.
- The unseen side is a ceiling (default 20%, at most 40%, can be 0): bridges between parts of the archive that never met, the thinnest sides, and things not looked at for a long time. It never grows to fill space.
- What the person turned away from is never shown.
- `drift()` measures how far the shown mix departs from the person's own; the tests hold it under 0.05.

## Where it runs
- Search (`lib/search`): words and meaning choose the hits, resonance spreads from them, relevance decides the set and the mirror arranges it. Results mix kinds; text, people and places appear beside images.
- The assistant uses the same search for questions and for what a new item touches.
- Today (`lib/engine/today.ts`, Home): up to four things from the archive.
  - Seeds are the person's present state: what they kept in the last 14 days (weight 1) and what they said something about (1.5 more). Flat inside the window; views seed nothing.
  - Two more seeds are a different corner of their own archive each day, so the set turns even when nothing new was kept.
  - The seeds resonate through the graph; the mirror fills each kind's slots in resonance order. One slot at most is the unseen side.
  - The seeds themselves are not shown back. What was looked at through the engine before today rests for 30 days. What the person says today moves tomorrow's set, so the set does not reshuffle under their hands.
- Discover (`lib/services/discover.ts`): things from outside the archive, reached only by following the person's own world outward.
  - The facts (makers, genres, movements) their present state resonates with most are followed to other works attached to them. The word that ties two kinds of their things together is followed into a kind they keep little of.
  - The unseen side starts the same walk from their thinnest sides and from what they have not looked at for a long time. There is no editorial list of prompts and no random pick.
  - What the providers return is arranged by the mirror. A kind the person never kept can only appear on the unseen side. Titles they turned away from never return; asking again reuses what is already waiting.
  - The unseen ceiling has a control on the Discover page (0 to 40%, kept on the device).
- Home shelves (`lib/services/home.ts`): rows of the person's own things around a fact or a word several of them share, ranked by resonance with their present state; a word that only repeats the kind is skipped; one row for what has gone quiet.
- The assistant's questions (`lib/assistant`): "lately" is the state seeds and what they recall, "quiet" is the longest-idle things, "near" and "find" go through search. Routing needs no model.
- Bridges (`bridges()` in `resonance.ts`): things that are the only connection between two parts of the archive (articulation points with at least two things on each side; unreviewed guesses do not count as a path). They come first on the unseen side.
- The interface shows results without explanations; reasons stay inside the engine.

## Not done yet
- The unseen ceiling is a device setting on Discover only; Search and Today use fixed ceilings (20% and one slot of four).
- No evaluation with real archives yet; the tests are synthetic.
