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

## What a kept thing says (`lib/engine/provenance.ts`)
Connecting an account pours in hundreds of things at once. They are the person's, but they do not all mean the same.
- **The day kept** is the day the person liked or added the thing at the provider, not the day it was imported. Lists, the weekly and yearly record, today's seeds and trends all use it.
- **Weight**: handed over one at a time 1; rated 0.8; liked 0.7; a library entry 0.5; on a playlist the person named 0.45; watched (from an export the person brought) 0.15, rising to 0.55 when they came back to it; on a save-for-later pile 0.1.
- **Diminishing returns**: what arrived in bulk counts as `2·√mass − 1` per kind, so one connected account cannot become the whole portrait. An archive kept by hand is unchanged.
- **Who made it** (channel, artist, author) is a thread like a word.
- Watch history never comes from an API: only from an export file the person uploads themself. It is a record of what they did elsewhere, weighed lightly, used to describe change; nothing is ranked by it to bring them back.

## Trends (`lib/engine/trends.ts`)
The last 30 days against the 180 before, by the day kept and by weight. Rising: a thread's share grew by at least 8 points and 1.6 times, or it is new, with at least two things. Fading: it was at least 10% of the earlier stretch and fell to a third or less. With fewer than four things in either window nothing is claimed. Shown on Insights as two short lists; an import made today moves nothing.

## Ranking what comes from outside (`lib/engine/taste-rank.ts`)
Used by the home wall and the palette API. Every kept thing is a voter, imports included, as loud as keeping it says (provenance), faded gently by age (half-life 225 days, never below 65%).
- A candidate is scored by how loudly the person's own things carry its words and makers, and how close it is to the archive as a whole. A maker counts 2.4 times a word.
- The order is built one place at a time; a voter already answered counts for less, so the first places spread over the person's interests in proportion.
- Boards lend words between things placed together. Resemblance to a refusal counts against, gently.
- One of a numbered series, and at most two works by one maker, among the first places.
- The unseen side: at most 15% of places on the home wall (ceiling 40%) go to works nothing kept speaks for, chosen by seed only, never resembling a refusal.
- `mixByTaste` / `tasteOpening` (`lib/palette.ts`) mix media in the person's proportions with a floor, and move works only a few places between visits.

### How the constants were set
`pnpm simulate:users` measures ranking rules on thousands of synthetic people (`lib/sim/`), in memory: no network, database, model or accounts. `pnpm tune:taste` searches the constants on two tuning worlds; results are read on seeds never tuned on, including a harsher one. Synthetic people only set global constants; nothing about one person enters another's ranking.
- Worth most: familiarity with the person's own words and makers, the proportional build, weighing makers.
- Not measurable there: boards, the maker-repeat penalty, recency, the refusal penalty. They are kept low for reasons outside the score. Two ideas that measured as nothing were removed (hearing a candidate through its nearest neighbours only; distrusting weak keeping beyond its weight).
- **What this does not show**: that real people agree. The generator's assumptions are mine; a rule can look good there and be wrong about a person.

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
- The assistant operates the app (`lib/assistant/actions.ts`, `index.ts`): its model reads a message and chooses from a fixed list of actions (keep, note, find, near, lately, quiet, trends, open a page, show a thing, put it on the board, like it, discover, sync an account, set the ABITUS ID). It chooses; the server checks every argument and acts. It cannot delete, and it cannot keep a name or a line the person did not write. What was done is said by the app, what was found is spoken from the results and filtered to sentences that name listed titles; only small talk is the model's own words. Links, lists, quotes and bare names are filed by the rules without a model.
- The assistant's questions (`lib/assistant`): "lately" is the state seeds and what they recall, "quiet" is the longest-idle things, "near" and "find" go through search. Routing needs no model.
- YouTube, when the person connected it, is also a source for Discover: the newest videos of a channel they keep from (by date, never by view count) and videos for the word that runs through what they keep. The provider's own ordering of a word search is outside the engine; the engine chooses the question and arranges the answers.
- A year as context on Home: what was kept around this time in an earlier year, else the earliest year with a few things.
- Discover also asks open sources that need no account: pictures (Wikimedia Commons, Art Institute of Chicago, Cleveland Museum of Art) and writing (Open Library, Wikipedia) for the two words that run strongest through what the person keeps, and YouTube with the project's own key. A word is asked in the sense its carriers give it ("jazz music", not the basketball team).
- In Discover a kind the person has not kept yet is not shut out: reached along one of their own threads it gets a standing share of 18%, so a new archive is not locked into the form of its first source. Everywhere inside the archive the rule stays: a kind never kept gets no mirror slot.
- Bridges (`bridges()` in `resonance.ts`): things that are the only connection between two parts of the archive (articulation points with at least two things on each side; unreviewed guesses do not count as a path). They come first on the unseen side.
- The interface shows results without explanations; reasons stay inside the engine.

## Not done yet
- The unseen ceiling is a device setting on Discover only; Search and Today use fixed ceilings (20% and one slot of four).
- No evaluation with real archives yet; the tests are synthetic.
