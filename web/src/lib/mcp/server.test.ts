import { describe, it, expect, beforeEach } from "vitest";
import { handleJsonRpc, TOOLS, type McpContext, type ToolHandlers } from "./server";

const logs: { tool: string; argsSummary: string; resultCount: number }[] = [];
const tools: ToolHandlers = {
  async searchMyArchive({ query, kind, limit }) {
    const all = [
      { id: "ent_1", kind: "album", title: "Journey in Satchidananda", subtitle: "Alice Coltrane", year: 1971, tags: ["jazz"], excerpt: null },
      { id: "ent_2", kind: "film", title: "Stalker", year: 1979, tags: [], excerpt: null },
    ];
    return all.filter((e) => e.title.toLowerCase().includes(query.toLowerCase()) && (!kind || e.kind === kind)).slice(0, limit);
  },
  async getMyTasteContext({ limit }) {
    return { entityCount: 2, kinds: [{ kind: "album", count: 1 }].slice(0, limit), tags: [], makers: [], genres: [], decades: [], acceptedRelations: 0, recent: [] };
  },
  async explainCulturalConnection({ entityIdA, entityIdB }) {
    if (entityIdA === "missing") throw new Error("One or both entities are not available");
    return { a: { id: entityIdA }, b: { id: entityIdB }, direct: [{ predicate: "same_era", layer: "world" }], shared: [], relationCount: 1 };
  },
  async getMyExperiences({ limit }) {
    return [{ id: "exp_1", note: "Saw it at the Barbican", reaction: "loved", happenedAt: "2024-01-01T00:00:00.000Z", entity: null }].slice(0, limit);
  },
};

function ctx(scopes = ["read"]): McpContext {
  return { workspaceId: "ws_test", tokenId: "tok_1", scopes, tools, log: async (e) => void logs.push(e) };
}

beforeEach(() => logs.splice(0));

describe("MCP JSON-RPC dispatch", () => {
  it("initialize negotiates a supported protocol version and announces tools", async () => {
    const r = await handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "0" } } }, ctx());
    expect(r?.result).toMatchObject({ protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "motive-context-gateway" } });
    const r2 = await handleJsonRpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } }, ctx());
    expect((r2?.result as { protocolVersion: string }).protocolVersion).toBe("2025-06-18");
  });

  it("notifications return nothing; unknown methods and malformed messages are JSON-RPC errors", async () => {
    expect(await handleJsonRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx())).toBeNull();
    const r = await handleJsonRpc({ jsonrpc: "2.0", id: 3, method: "resources/list" }, ctx());
    expect(r?.error?.code).toBe(-32601);
    const bad = await handleJsonRpc({ foo: 1 }, ctx());
    expect(bad?.error?.code).toBe(-32600);
    expect((await handleJsonRpc({ jsonrpc: "2.0", id: 9, method: "ping" }, ctx()))?.result).toEqual({});
  });

  it("tools/list exposes the four read-only tools with JSON schemas", async () => {
    const r = await handleJsonRpc({ jsonrpc: "2.0", id: 4, method: "tools/list" }, ctx());
    const names = (r?.result as { tools: { name: string; inputSchema: unknown }[] }).tools.map((t) => t.name);
    expect(names).toEqual(["search_my_archive", "get_my_taste_context", "explain_cultural_connection", "get_my_experiences"]);
    expect(TOOLS.every((t) => (t.inputSchema as { type: string }).type === "object")).toBe(true);
    const none = await handleJsonRpc({ jsonrpc: "2.0", id: 5, method: "tools/list" }, ctx([]));
    expect((none?.result as { tools: unknown[] }).tools).toEqual([]);
  });

  it("tools/call validates arguments, returns text + structured content and writes the access log", async () => {
    const r = await handleJsonRpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "search_my_archive", arguments: { query: "satchid" } } }, ctx());
    const result = r?.result as { content: { type: string; text: string }[]; structuredContent: { items: { id: string }[]; count: number }; isError: boolean };
    expect(result.isError).toBe(false);
    expect(result.structuredContent.count).toBe(1);
    expect(result.structuredContent.items[0].id).toBe("ent_1");
    expect(JSON.parse(result.content[0].text).items[0].title).toBe("Journey in Satchidananda");
    expect(logs).toEqual([{ tool: "search_my_archive", argsSummary: '{"query":"satchid"}', resultCount: 1 }]);

    const invalid = await handleJsonRpc({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "search_my_archive", arguments: { query: "" } } }, ctx());
    expect(invalid?.error?.code).toBe(-32602);
    const unknown = await handleJsonRpc({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "delete_everything", arguments: {} } }, ctx());
    expect(unknown?.error?.message).toMatch(/Unknown tool/);
    const noScope = await handleJsonRpc({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "search_my_archive", arguments: { query: "x" } } }, ctx(["none"]));
    expect(noScope?.error?.message).toMatch(/scope/);
  });

  it("tool failures come back as isError results (not protocol errors) and are logged with -1", async () => {
    const r = await handleJsonRpc({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "explain_cultural_connection", arguments: { entityIdA: "missing", entityIdB: "ent_2" } } }, ctx());
    expect((r?.result as { isError: boolean }).isError).toBe(true);
    expect(logs[0]).toMatchObject({ tool: "explain_cultural_connection", resultCount: -1 });
    const ok = await handleJsonRpc({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "explain_cultural_connection", arguments: { entityIdA: "ent_1", entityIdB: "ent_2" } } }, ctx());
    expect((ok?.result as { structuredContent: { relationCount: number } }).structuredContent.relationCount).toBe(1);
    const exp = await handleJsonRpc({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "get_my_experiences", arguments: {} } }, ctx());
    expect((exp?.result as { structuredContent: { count: number } }).structuredContent.count).toBe(1);
    const taste = await handleJsonRpc({ jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "get_my_taste_context", arguments: { limit: 5 } } }, ctx());
    expect((taste?.result as { structuredContent: { entityCount: number } }).structuredContent.entityCount).toBe(2);
  });
});
