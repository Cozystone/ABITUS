# MOTIVE — Status Report (PART 15 format) · 2026-10-16 (rev. 3, post-MVP stabilization)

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
- Ops: `vercel env pull` always rewrites `.env.local` with production credentials; the development override file must stay in place.
- Performance: cose layout at scale; the Constellation redesign must adopt focus-first expansion.

## DECISION
**CONTINUE** into the UI/UX reconstruction directive with the existing data model, tests and production deployment as the regression baseline.

## NEXT STEPS
1. UI/UX reconstruction (Phases 0–7 of the new directive) with gates A–H.
2. Real-device mobile verification on the production URL.
3. Gate 6 user sessions after the reconstruction.
