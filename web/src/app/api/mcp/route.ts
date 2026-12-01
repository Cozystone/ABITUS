import { issuer } from "@/lib/mcp/oauth";
import { NextResponse } from "next/server";
import { authenticateBearer, appendAccessLog } from "@/lib/mcp/auth";
import { dbTools } from "@/lib/mcp/tools";
import { handleJsonRpc } from "@/lib/mcp/server";

/**
 * ABITUS Context Gateway: remote MCP server (Streamable HTTP transport, JSON responses). Authentication is a fixed
 * Bearer token (ai_access_token) which Claude custom connectors accept as a request header; no SSE stream is offered,
 * so GET answers 405 as the spec allows.
 */
export const dynamic = "force-dynamic";

function unauthorized(): NextResponse {
  return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized: send Authorization: Bearer <ABITUS AI token>" } }, { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/api/mcp", scope="read"` } });
}

export async function POST(req: Request) {
  const auth = await authenticateBearer(req.headers);
  if (!auth) return unauthorized();
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const ctx = {
    workspaceId: auth.workspaceId,
    tokenId: auth.tokenId,
    scopes: auth.scopes,
    tools: dbTools(auth.workspaceId),
    log: (entry: { tool: string; argsSummary: string; resultCount: number }) => appendAccessLog(auth.workspaceId, auth.tokenId, entry),
  };
  if (Array.isArray(body)) {
    // JSON-RPC batches were removed in protocol 2025-06-18; older clients may still send them.
    const out = (await Promise.all(body.map((m) => handleJsonRpc(m, ctx)))).filter((r) => r !== null);
    return out.length ? NextResponse.json(out) : new Response(null, { status: 202 });
  }
  const res = await handleJsonRpc(body, ctx);
  if (res === null) return new Response(null, { status: 202 });
  return NextResponse.json(res, { headers: { "MCP-Protocol-Version": "2025-06-18" } });
}

export async function GET() {
  return new Response("Method Not Allowed: this MCP server uses JSON responses over POST only", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
