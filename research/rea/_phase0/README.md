# PHASE 0 — REA Environment Verification (2026-10-16)

## Status: GREEN (JavaScript / browser analysis) · YELLOW (native engines not configured)

## What was verified

| Check | Result | Evidence file |
|---|---|---|
| REA MCP server registered for Claude Code | healthy, `C:\Users\anseo\.claude.json` → `npx -y rea-agents@6.5.0 mcp` | `doctor.json` |
| REA CLI reachable | `npx -y rea-agents@6.5.0 doctor --client claude_code --json` exit 0 | `doctor.json`, `doctor.stderr.txt` |
| MCP tools connected in this session | `binary_session {}` returned full capability inventory | `mcp-binary-session.json` |
| Node runtime | 22.22.2 | `doctor.json` |
| Native engines (Hopper / Ghidra / IDA / JADX) | **not configured** in the CLI environment (`GHIDRA_INSTALL_DIR` is set only inside the MCP registration env) | `doctor.json` → `informational_checks` |
| Browser runtime capture | Chrome 155 launched headless by REA (`capture_browser_scenario`) | `../excalidraw/evidence/*.json`, `../arena/evidence/*.json` |

## Exact invocations

```bash
npx -y rea-agents@6.5.0 doctor --client claude_code --json > research/rea/_phase0/doctor.json
```

MCP calls made from this session (all retained in the session ledger and exported to `evidence-bundle.json`, 16 records, 309 MB, git-ignored):

| Operation | Target | Evidence ID (parent) |
|---|---|---|
| `binary_session` | — | session inventory (`mcp-binary-session.json`) |
| `analyze_javascript_application` | cytoscape 3.34.4 `dist/cytoscape.esm.mjs` | `ev_23447ea76f7fba1dae366bc017e3a9c508a7f3f8c07f0ceaf3c70359d969cbb5` |
| `analyze_javascript_application` | sigma 4.0.3 `dist/sigma.esm.js` | `ev_9b29cb991674e480c8cf10f73fda5be02bca354d6a27bb4718073256b1a017fc` |
| `analyze_javascript_application` | @tldraw/editor 5.5.2 barrel `dist-esm/index.mjs` | `ev_4c9d2852e55642e0d70eb60cf9d5e2b793ffb14766181be70ed5973df93ff6e2` |
| `analyze_javascript_application` | @tldraw/editor 5.5.2 Editor + managers (16 files) | `ev_69ae5db43195a8ba09268e03e6e90f42690209008b1600ae2326a52ce15df72e` |
| `analyze_javascript_application` | @tldraw/store 5.5.2 Store/RecordsDiff/Schema (8 files) | `ev_9df4f8f67e6730c7e7be792f860a94ea1df4fa9c247f87141e52f763995750a6` |
| `analyze_javascript_application` | @excalidraw/excalidraw 0.18.1 `dist/prod/*.js` (7 files) | `ev_2b9f38c2c5c93cbf2978d198c49f481a7dad4ece254f56cddb6869715167f1c3` |
| `capture_browser_scenario` | https://excalidraw.com/ (network) | `ev_fd2d86614a26c2fca9c1f1fb539879db1d7082f10e1648a9580d563473f5b654` |
| `capture_browser_scenario` | https://excalidraw.com/ (DOM, storage, a11y) | `ev_83e1978abb0a18008b494a3066c0e72de7d9a2f55031af30d95711a0f27501ec` |
| `capture_browser_scenario` | https://www.are.na/explore (network, DOM, storage) | `ev_ad74e9133079c9cc52208f291edb182b40410e8833e5eadfcaecf2e5e3d7058d` |
| `capture_browser_scenario` | https://api.are.na/v2/channels/arena-influences?per=6 (response body) | `ev_459c7c2a21b0ca3ad9a344c67202448d2343cfb8aa0bcd62fbf460fb4ff1b4f4` |
| `export_evidence_bundle` | session → `evidence-bundle.json` | 16 records |

## Targets that were NOT analyzed and why

- **Figma, Miro, Fabrie, Pinterest, Cosmos, mymind, Eagle, Obsidian, Logseq, TheBrain, Neo4j Bloom**: no licensed local installation exists on this machine (searched `%LOCALAPPDATA%`, `Program Files`, `%APPDATA%`; only unrelated ASARs found). Their proprietary web bundles are served under terms that do not grant redistribution, so REA was not pointed at them. Public documentation was used only to shape questions, never as "verified" findings.
- **Native engines**: not needed for any Phase 1 target (all targets are JavaScript packages or public web pages). Setting `GHIDRA_INSTALL_DIR` for the CLI is a one-line fix if native targets become relevant.

No analysis result above is fabricated; every row corresponds to a tool call whose record is in `evidence-bundle.json`.
