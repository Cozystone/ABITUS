import { exchange, oauthLifetime } from "@/lib/mcp/oauth";
export async function POST(req: Request) {
  const token = await exchange(new URLSearchParams(await req.text()));
  return Response.json(token ? { access_token: token, token_type: "Bearer", scope: "read", expires_in: oauthLifetime } : { error: "invalid_grant" },
    { status: token ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
