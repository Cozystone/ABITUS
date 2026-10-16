import { NextResponse } from "next/server";
import { verifyValue } from "@/lib/connect/crypto";
import { verifyChallenge } from "@/lib/connect/pkce";
import { MOCK_ENABLED } from "@/lib/connect/providers/mock";

/** Fake token endpoint (MOTIVE_MOCK_OAUTH=1 only): checks the signed code and the PKCE verifier like a real server. */
export async function POST(req: Request) {
  if (!MOCK_ENABLED()) return new Response("Not found", { status: 404 });
  const body = new URLSearchParams(await req.text());
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (body.get("grant_type") === "refresh_token") {
    if (!body.get("refresh_token")?.startsWith("mock-refresh-")) return fail("invalid_grant");
    return NextResponse.json({ access_token: `mock-access-${Date.now()}`, token_type: "Bearer", expires_in: 3600 });
  }
  if (body.get("grant_type") !== "authorization_code") return fail("unsupported_grant_type");
  const payload = verifyValue(body.get("code") ?? "");
  if (!payload) return fail("invalid_grant");
  const { challenge, redirectUri, exp, user } = JSON.parse(payload) as { challenge: string; redirectUri: string; exp: number; user: string };
  if (exp < Date.now()) return fail("invalid_grant");
  if (redirectUri !== body.get("redirect_uri")) return fail("invalid_grant");
  if (!verifyChallenge(body.get("code_verifier") ?? "", challenge)) return fail("invalid_grant");
  return NextResponse.json({
    access_token: `mock-access-${Date.now()}`,
    refresh_token: `mock-refresh-${Date.now()}`,
    token_type: "Bearer",
    expires_in: 3600,
    scope: "library-read",
    user: { id: user, name: "Mock User" },
  });
}
