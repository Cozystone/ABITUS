# Mobile Capture — design and implementation (priority 5)

Goal: a general user completes a capture from a phone in the fewest actions, from any of the four everyday situations: *I see a thing* (camera), *I already have a photo* (library), *I found a page/video/track* (share or paste a link), *I thought of a line* (note).

## Reference mechanism (REA)
Web Share Target as shipped by Squoosh — `research/rea/pwa-share-target/web-share-target-manifest.md` (`ev_9d797db4…`). Findings used: `display: standalone` + `share_target` with `method: POST`, `enctype: multipart/form-data`, a URL flag to distinguish share entries, and `files` accept lists.

## Flows and action counts (measured on the local build, Pixel 7 emulation)

| Situation | Actions after unlocking the phone | Path |
|---|---|---|
| Photograph a thing | Open MOTIVE → tap **Camera** → shoot → confirm | `/m/capture` → `<input capture="environment">` → `/api/capture/upload` (sharp variants, sha256, dominant colour) → placed on the canvas |
| Share a photo from Photos | Share sheet → **MOTIVE** | OS POSTs `files[]` to `/capture/share` → saved → `/m/capture?saved=…` with a toast |
| Share a page / video / track from the browser or another app | Share sheet → **MOTIVE** | OS POSTs `url`/`text` → OpenGraph/oEmbed lookup → saved → toast |
| Paste a link or type a title | Open MOTIVE → tap **Link** → paste → **Save** (→ pick one if several catalogue matches) | `/api/capture/resolve` then `/api/capture/save`; a single provider-backed match saves immediately |
| Write a line | Open MOTIVE → tap **Note** → type → **Save** | saved as `text`, placed on the canvas |
| Not logged in when sharing | Share sheet → MOTIVE → log in | link/text is parked in a 10-minute cookie and pre-filled after login; files cannot be kept across login, so the screen says "share the photo again" |

Everything saves immediately with "place on canvas" on; refinement (title, note, privacy) happens later on the entity page. The screen shows the last 12 captures so the user sees the archive growing.

## Implementation
- `web/src/app/manifest.ts` — PWA manifest (`start_url: /m/capture`, standalone, icons under `public/icons/`, `share_target` with `title`, `text`, `url`, `files: image/*`).
- `web/src/app/capture/share/route.ts` — share-target POST handler (session-gated; anonymous → `/login?next=/m/capture` with a pending-share cookie).
- `web/src/app/m/capture/page.tsx` + `web/src/components/mobile/MobileCapture.tsx` — four large entry tiles, camera/library inputs, candidate picker when a lookup is ambiguous, toast feedback, recent grid.
- `web/src/components/MobileNav.tsx` — bottom tab bar below `md` with a central **+** that opens capture; desktop header nav and the desktop capture bar are hidden on phones.
- Login honours `?next=` for app paths only.

## Verified
`web/e2e/mobile-capture.spec.ts` (Pixel 7 emulation): image share → saved with `sharedFrom: share-target`, source provider `share`, canvas placement, toast and bottom nav; text share → note; anonymous share → login redirect with pending cookie; `/m/capture` note in two taps with camera/library inputs present and no horizontal overflow. 4/4 passing.

## Not yet verified
- Real device share sheet (Android Chrome install + share) and iOS Safari (share targets need the PWA installed; iOS limits file shares). Needs a phone on the production URL.
- Camera permission prompts and HEIC photos from iPhones (sharp accepts HEIC only when built with libheif; the handler will report "Unsupported or unrecognized image format"). Mitigation to add: client-side re-encode to JPEG before upload.
