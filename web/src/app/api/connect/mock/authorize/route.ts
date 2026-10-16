import { signValue } from "@/lib/connect/crypto";
import { MOCK_ENABLED } from "@/lib/connect/providers/mock";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Fake authorization server consent page (MOTIVE_MOCK_OAUTH=1 only). "Allow" sends a signed code (carrying the PKCE
 * challenge) back to the redirect URI; "Deny" returns error=access_denied, like a real provider.
 */
export async function GET(req: Request) {
  if (!MOCK_ENABLED()) return new Response("Not found", { status: 404 });
  const u = new URL(req.url);
  const state = u.searchParams.get("state") ?? "";
  const challenge = u.searchParams.get("code_challenge") ?? "";
  const redirectUri = u.searchParams.get("redirect_uri") ?? "";
  if (!state || !challenge || !redirectUri || new URL(redirectUri).origin !== u.origin) return new Response("invalid_request", { status: 400 });
  const code = signValue(JSON.stringify({ challenge, redirectUri, exp: Date.now() + 5 * 60_000, user: "mock-user-1" }));
  const allow = new URL(redirectUri);
  allow.searchParams.set("code", code);
  allow.searchParams.set("state", state);
  const deny = new URL(redirectUri);
  deny.searchParams.set("error", "access_denied");
  deny.searchParams.set("state", state);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mock provider · Authorize MOTIVE</title>
<style>body{font-family:system-ui,sans-serif;max-width:420px;margin:12vh auto;padding:0 20px;color:#111}h1{font-size:20px}p{color:#555;font-size:14px}a{display:inline-block;padding:10px 16px;border-radius:8px;text-decoration:none;font-size:14px;margin-right:8px}.allow{background:#111;color:#fff}.deny{border:1px solid #ccc;color:#333}</style></head>
<body><h1>Mock provider</h1><p><strong>MOTIVE</strong> wants to read your library (scope: <code>${esc(u.searchParams.get("scope") ?? "library-read")}</code>). This page stands in for a real provider's consent screen.</p>
<p><a class="allow" data-testid="mock-allow" href="${esc(allow.toString())}">Allow</a><a class="deny" data-testid="mock-deny" href="${esc(deny.toString())}">Deny</a></p></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
