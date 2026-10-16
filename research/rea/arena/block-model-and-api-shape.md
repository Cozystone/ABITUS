# REA Evidence — Are.na (Group B: Visual Archive)

- **Target**: https://www.are.na (public web app) and the public REST API `https://api.are.na/v2`
- **Target version**: production deployment `dpl_As4Cn5WbVqacM8ctcfc7v4FeGiGi` observed 2026-10-16 (Next.js build id `biVLBeHrJxZj-_2n8XPxX`)
- **Mechanisms**: block/channel data model, media variants, grid rendering, client state.
- **Analysis method**: REA passive runtime observation via `capture_browser_scenario` (REA-owned headless Chrome, empty profile, no login). Only public pages and the public, documented v2 API were requested; no credentials, no scraping beyond one page and one 6-item API page. Storage values hashed by REA.
- **Actual REA tool invocation**:
  - `capture_browser_scenario {start_url: https://www.are.na/explore, actions:[wait 8000], capture:{at_end:[url,dom,storage], events:[console,network]}}` → `ev_ad74e9133079c9cc52208f291edb182b40410e8833e5eadfcaecf2e5e3d7058d` (complete; 214 events)
  - `capture_browser_scenario {start_url: https://api.are.na/v2/channels/arena-influences?per=6, capture:{network:{response_body:true}}}` → `ev_459c7c2a21b0ca3ad9a344c67202448d2343cfb8aa0bcd62fbf460fb4ff1b4f4` (complete)
- **Evidence files**: `research/rea/arena/evidence/capture-arena-explore.json`, `capture-arena-api-v2-channel.json`, decoded body `arena-v2-channel-arena-influences.summary.json`.

## Observed behavior

### Front end
- Next.js pages router (`/_next/static/chunks/pages/explore-*.js`, `__NEXT_DATA__` present), Stitches-style atomic CSS classes (`c-xxxx`, `PJLV`), Fathom analytics.
- Data fetching goes to **`https://api.are.na/graphql`** (fetch) for the app; the documented REST v2 remains available.
- Grid is virtualized: 12 `.virtuoso-grid-item` cells (react-virtuoso) with `data-index`, `data-grid-cell-content`, and drag-and-drop attributes `data-drag-preview-hidden`, `data-drop-target-for-element` (Atlassian pragmatic-drag-and-drop attribute names). So the archive grid is a **virtualized, drop-target grid**, not a canvas.
- localStorage on anonymous load: `hooks.navSearchRecentResults.anonymous`, `hooks.clientPreferences.anonymous.reducedMotion`.

### Data model (REST v2 response, decoded from `ev_459c7c2a…`)
- `Channel {id, title, slug, status: closed|public|private, kind, length, published, open, collaboration, collaborator_count, contents[], user, owner, base_class:"Channel"}`.
- `Block` with `base_class:"Block"` and `class ∈ {Image, Text, Link, Media, Attachment}` (Image/Text/Link/Media observed in this page). Every block carries the **same envelope** regardless of class: `title, generated_title, content, content_html, description, description_html, source?, image?, embed?, attachment?, metadata, user, state, visibility, comment_count`. Class-specific payloads are nullable fields on that envelope.
- The **connection** (membership of a block in a channel) is modeled separately on the block: `connection_id, connected_at, connected_by_user_*, position, selected`. Same block can be connected to many channels.
- `source {url, title, provider{name,url}}` keeps provenance for Link/Media/Image-from-URL blocks. `embed {url, type, title, author_name, author_url, source_url, thumbnail_url, width, height, html}` is oEmbed-shaped.
- `image` has fixed variants `thumb` (400 inside), `square` (440 cover), `display` (1200 inside), `large` (1800 inside), `original {url, file_size}`. Variant URLs are `https://images.are.na/<base64 JSON {bucket, key, edits:{resize, webp:{quality:75}, jpeg:{quality:75}, rotate}}>` — i.e. an **on-the-fly image transform service keyed by a signed-less JSON edit spec** (Serverless Image Handler pattern); originals on CloudFront.

## Confirmed findings
1. Uniform block envelope with nullable per-class payloads + separate connection record (block ↔ channel many-to-many with position).
2. Provenance (`source`) and oEmbed (`embed`) retained per block.
3. Named image variants rendered on demand from a JSON edit spec.
4. Virtualized drag-and-drop grid for archive browsing.

## Hypotheses
- GraphQL schema details were not inspected (bodies not captured for the app's POSTs); REST v2 is treated as the reference shape.

## Limitations
- Passive observation of two public resources; no authenticated behavior, no infinite-scroll pagination, no write paths observed. Are.na's terms were respected: no bulk collection.

## Architectural decision for MOTIVE
- `Source` (provenance: url, provider, title, oEmbed) is separate from `CulturalEntity` (the cultural object) and from `CanvasObject` (placement). This mirrors Are.na's source/block/connection split and lets one entity appear in many collections/canvases.
- Media variants: store originals in object storage and generate named variants (`thumb`, `display`, `large`) at upload time; URL-encoded transform specs are deferred.
- Archive view: virtualized grid with the same records as the canvas.
