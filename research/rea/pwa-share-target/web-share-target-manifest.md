# REA Evidence — Web Share Target (mobile capture reference)

- **Target**: Squoosh (https://squoosh.app), a production PWA by the Chrome team that receives images from the mobile share sheet.
- **Target version**: manifest served 2026-10-16, sha256 `34d556b93118e40c469bb55cdfb30f6ff6a2800fff42e0310d97cae409e41f59` (1,322 bytes).
- **Mechanism**: how a web app registers as a share target so that "Share → App" on Android/iOS delivers files, URLs and text with one tap. This is the core interaction for MOTIVE's mobile capture (priority 5).
- **Analysis method**: REA `capture_browser_scenario` (REA-owned headless Chrome 155) fetching the manifest with response body retained. Passive, public resource, no login.
- **Actual REA tool invocation**: `capture_browser_scenario {browser: launch chrome.exe headless, start_url: "https://squoosh.app/manifest.json", actions: [wait 2500], capture: {events:[network], network:{response_body:true}}}` → `ev_9d797db414554a65a646752b4ca3a4556eefcbde8243654f82133f988cd1f26d` (complete).
- **Evidence files**: `evidence/squoosh-manifest.summary.json` (decoded body).

## Observed behavior
```json
"display": "standalone",
"share_target": {
  "action": "/?utm_medium=PWA&utm_source=share-target&share-target",
  "method": "POST",
  "enctype": "multipart/form-data",
  "params": { "files": [ { "name": "file", "accept": ["image/*"] } ] }
}
```
- Files arrive as a **POST multipart form** to `action`; the query string flags the share-target entry so the app can route to the import flow.
- `display: standalone` is required for the OS to list the installed app in the share sheet.
- Only `files` is declared here; the spec's `params` also allow `title`, `text`, `url` for text/link shares.

## Confirmed findings
1. Share-sheet delivery of images to a web app is a manifest declaration + a POST handler; no native code.
2. Entry is distinguished by a URL flag so the app can open a dedicated import UI.

## Hypotheses
- Squoosh handles the POST in a service worker (`fetch` event) and forwards the file to the page via Cache/IndexedDB — not observed here (service workers were blocked in the capture).

## Limitations
- Only the manifest was observed; the handler code path and iOS behaviour (iOS supports share targets only for installed PWAs since 16.4, files limited) were not exercised.

## Architectural decision for MOTIVE
- Add `manifest.webmanifest` with `display: standalone` and `share_target` declaring `url`, `text`, `title` and `files` (`image/*`), action `/capture/share` (POST). The route handler stores the share server-side (session-gated) and redirects to `/m/capture?share=<id>`; unauthenticated shares land on login and resume.
- Mobile capture page `/m/capture`: one primary action per input kind — camera (`<input capture="environment">`), photo library, paste link, write text — with place-on-canvas on by default.
- Service-worker-free first version (Next.js route handler receives the POST directly), which is simpler and fully testable with Playwright.
