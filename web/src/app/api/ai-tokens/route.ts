import { z } from "zod";
import { withUser, ApiError, parseJson } from "@/lib/api";
import { createAiToken, listAiTokens, revokeAiToken, listAccessLogs } from "@/lib/mcp/auth";

/** Tokens for the Context Gateway. GET lists them (?logs=1 adds the latest access-log rows); POST shows the raw token once. */
export async function GET(req: Request) {
  return withUser(async (user) => {
    const withLogs = new URL(req.url).searchParams.get("logs") === "1";
    return { tokens: await listAiTokens(user.workspaceId), ...(withLogs ? { logs: await listAccessLogs(user.workspaceId) } : {}) };
  });
}

const Create = z.object({ name: z.string().min(1).max(80).default("Claude"), scopes: z.array(z.enum(["read"])).min(1).default(["read"]) });

export async function POST(req: Request) {
  return withUser(async (user) => {
    const body = await parseJson(req, Create);
    const existing = await listAiTokens(user.workspaceId);
    if (existing.filter((t) => !t.revokedAt).length >= 20) throw new ApiError(400, "Too many active tokens (max 20); revoke one first");
    return createAiToken(user.workspaceId, body.name, body.scopes);
  });
}

export async function DELETE(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    let id = url.searchParams.get("id");
    if (!id) id = (await req.json().catch(() => ({}))).id ?? null;
    if (!id) throw new ApiError(400, "Missing token id");
    const ok = await revokeAiToken(user.workspaceId, id);
    if (!ok) throw new ApiError(404, "No such active token");
    return { ok: true };
  });
}
