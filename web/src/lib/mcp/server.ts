/**
 * ABITUS Context Gateway: a minimal, read-only MCP server over Streamable HTTP (JSON-RPC 2.0, single POST per
 * message). This module is pure: the tool implementations and the audit log come in through `McpContext`, so the
 * dispatcher is unit-tested with fakes and the route plugs in the database-backed ones.
 */
import { z } from "zod";

export const SERVER_INFO = { name: "motive-context-gateway", version: "0.1.0" };
export const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
export const DEFAULT_PROTOCOL = "2025-06-18";

export interface ToolResultItem {
  id: string;
  [k: string]: unknown;
}

/** What the tool layer must provide; every method is read-only and already filtered for privacy. */
export interface ToolHandlers {
  searchMyArchive(args: { query: string; kind?: string; limit: number }): Promise<ToolResultItem[]>;
  getMyTasteContext(args: { limit: number }): Promise<Record<string, unknown> & { entityCount: number }>;
  explainCulturalConnection(args: { entityIdA: string; entityIdB: string }): Promise<Record<string, unknown> & { relationCount: number }>;
  getMyExperiences(args: { limit: number }): Promise<ToolResultItem[]>;
}

export interface McpContext {
  workspaceId: string;
  tokenId: string | null;
  scopes: string[];
  tools: ToolHandlers;
  log(entry: { tool: string; argsSummary: string; resultCount: number }): Promise<void>;
}

const Limit = z.number().int().min(1).max(100).optional();
const ToolArgs = {
  search_my_archive: z.object({ query: z.string().min(1).max(200), kind: z.string().max(40).optional(), limit: Limit }),
  get_my_taste_context: z.object({ limit: Limit }),
  explain_cultural_connection: z.object({ entityIdA: z.string().min(1).max(80), entityIdB: z.string().min(1).max(80) }),
  get_my_experiences: z.object({ limit: Limit }),
} as const;
export type ToolName = keyof typeof ToolArgs;

export const TOOLS: { name: ToolName; title: string; description: string; inputSchema: Record<string, unknown>; scope: "read" }[] = [
  {
    name: "search_my_archive",
    title: "Search my archive",
    description: "Search the user's ABITUS archive (films, music, albums, artists, places, objects, images, notes, links...). Returns matching entities with id, kind, title, subtitle, year, tags and a short excerpt. Items the user excluded from AI are never returned.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Free text matched against title, subtitle, description and tags" }, kind: { type: "string", description: "Optional entity kind filter (film, music, album, artist, person, place, object, brand, artwork, video, image, url, text, note, food, experience)" }, limit: { type: "integer", minimum: 1, maximum: 100, default: 20 } }, required: ["query"] },
    scope: "read",
  },
  {
    name: "get_my_taste_context",
    title: "Get my taste context",
    description: "A structured summary of the user's taste built from their archive: counts per kind, recurring tags, recurring makers (artists, directors, designers...) from accepted relations, recent additions. Facts only; nothing generated.",
    inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 100, default: 20, description: "How many entries per list" } } },
    scope: "read",
  },
  {
    name: "explain_cultural_connection",
    title: "Explain a connection between two items",
    description: "The relations ABITUS holds between two entities of the user's archive: direct relations (layer world/personal/interpretation, source, evidence) and shared neighbours one hop away.",
    inputSchema: { type: "object", properties: { entityIdA: { type: "string" }, entityIdB: { type: "string" } }, required: ["entityIdA", "entityIdB"] },
    scope: "read",
  },
  {
    name: "get_my_experiences",
    title: "Get my lived experiences",
    description: "Recent experiences the user logged (note, reaction, date, linked item).",
    inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 100, default: 20 } } },
    scope: "read",
  },
];

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}
export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

const err = (id: JsonRpcResponse["id"], code: number, message: string, data?: unknown): JsonRpcResponse => ({ jsonrpc: "2.0", id, error: { code, message, ...(data !== undefined ? { data } : {}) } });
const ok = (id: JsonRpcResponse["id"], result: unknown): JsonRpcResponse => ({ jsonrpc: "2.0", id, result });

export function isJsonRpcRequest(x: unknown): x is JsonRpcRequest {
  return !!x && typeof x === "object" && (x as JsonRpcRequest).jsonrpc === "2.0" && typeof (x as JsonRpcRequest).method === "string";
}

function summarize(args: Record<string, unknown>): string {
  return JSON.stringify(args).slice(0, 300);
}

/** Dispatch one JSON-RPC message. Notifications (no id) return null. */
export async function handleJsonRpc(msg: unknown, ctx: McpContext): Promise<JsonRpcResponse | null> {
  if (!isJsonRpcRequest(msg)) return err(null, -32600, "Invalid Request");
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  const params = (msg.params ?? {}) as Record<string, unknown>;
  switch (msg.method) {
    case "initialize": {
      const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : DEFAULT_PROTOCOL;
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : DEFAULT_PROTOCOL;
      return ok(id, { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: "Read-only access to the user's ABITUS archive. Use search_my_archive to find items, get_my_taste_context for an overview, explain_cultural_connection for links between two items, get_my_experiences for what they lived." });
    }
    case "ping":
      return ok(id, {});
    case "notifications/initialized":
    case "notifications/cancelled":
    case "notifications/roots/list_changed":
      return null;
    case "tools/list":
      return ok(id, { tools: TOOLS.filter((t) => ctx.scopes.includes(t.scope)).map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })) });
    case "tools/call": {
      const name = params.name as string;
      const def = TOOLS.find((t) => t.name === name);
      if (!def) return err(id, -32602, `Unknown tool: ${name}`);
      if (!ctx.scopes.includes(def.scope)) return err(id, -32602, `Token lacks the "${def.scope}" scope`);
      const parsed = ToolArgs[def.name].safeParse(params.arguments ?? {});
      if (!parsed.success) return err(id, -32602, "Invalid tool arguments", parsed.error.issues);
      try {
        const { structured, count } = await callTool(def.name, parsed.data as never, ctx.tools);
        await ctx.log({ tool: def.name, argsSummary: summarize(parsed.data as Record<string, unknown>), resultCount: count });
        return ok(id, { content: [{ type: "text", text: JSON.stringify(structured, null, 2) }], structuredContent: structured, isError: false });
      } catch (e) {
        await ctx.log({ tool: def.name, argsSummary: summarize(parsed.data as Record<string, unknown>), resultCount: -1 }).catch(() => undefined);
        return ok(id, { content: [{ type: "text", text: `Error: ${(e as Error).message}` }], isError: true });
      }
    }
    default:
      if (isNotification) return null;
      return err(id, -32601, `Method not found: ${msg.method}`);
  }
}

async function callTool(name: ToolName, args: Record<string, unknown>, tools: ToolHandlers): Promise<{ structured: Record<string, unknown>; count: number }> {
  switch (name) {
    case "search_my_archive": {
      const items = await tools.searchMyArchive({ query: args.query as string, kind: args.kind as string | undefined, limit: (args.limit as number | undefined) ?? 20 });
      return { structured: { items, count: items.length }, count: items.length };
    }
    case "get_my_taste_context": {
      const r = await tools.getMyTasteContext({ limit: (args.limit as number | undefined) ?? 20 });
      return { structured: r, count: r.entityCount };
    }
    case "explain_cultural_connection": {
      const r = await tools.explainCulturalConnection({ entityIdA: args.entityIdA as string, entityIdB: args.entityIdB as string });
      return { structured: r, count: r.relationCount };
    }
    case "get_my_experiences": {
      const items = await tools.getMyExperiences({ limit: (args.limit as number | undefined) ?? 20 });
      return { structured: { items, count: items.length }, count: items.length };
    }
  }
}
