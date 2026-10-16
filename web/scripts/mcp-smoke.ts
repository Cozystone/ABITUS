/**
 * Manual check of the MOTIVE Context Gateway from outside the app. Creates nothing: it performs
 * initialize -> notifications/initialized -> tools/list -> tools/call search_my_archive and prints the JSON.
 *
 *   MOTIVE_MCP_TOKEN=mtv_... MOTIVE_BASE_URL=https://motive-blue.vercel.app pnpm exec tsx scripts/mcp-smoke.ts [query]
 */
const BASE = (process.env.MOTIVE_BASE_URL ?? "http://localhost:3131").replace(/\/$/, "");
const TOKEN = process.env.MOTIVE_MCP_TOKEN;
const QUERY = process.argv[2] ?? "a";

if (!TOKEN) {
  console.error("Set MOTIVE_MCP_TOKEN (create one on /w/connect).");
  process.exit(2);
}

let id = 0;
async function rpc(method: string, params?: unknown, notification = false) {
  const body: Record<string, unknown> = { jsonrpc: "2.0", method, ...(params !== undefined ? { params } : {}) };
  if (!notification) body.id = ++id;
  const res = await fetch(`${BASE}/api/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) });
  const text = await res.text();
  console.log(`\n→ ${method}  (HTTP ${res.status})`);
  if (!text) return null;
  const json = JSON.parse(text);
  console.log(JSON.stringify(json, null, 2));
  if (json.error) throw new Error(`${method}: ${json.error.message}`);
  return json.result;
}

(async () => {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mcp-smoke", version: "0.1" } });
  await rpc("notifications/initialized", undefined, true);
  const list = await rpc("tools/list");
  const call = await rpc("tools/call", { name: "search_my_archive", arguments: { query: QUERY, limit: 5 } });
  console.log(`\nOK: ${list.tools.length} tools, ${call.structuredContent?.count ?? 0} results for "${QUERY}"`);
})().catch((e) => {
  console.error("FAILED:", (e as Error).message);
  process.exit(1);
});
