import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getProvider } from "@/lib/connect";
import { generateCodeVerifier, randomState } from "@/lib/connect/pkce";
import { redirectUriFor, setOAuthTransaction, publicOrigin } from "@/lib/connect/oauth-cookie";

/** Begin the authorization-code flow: PKCE + state in an httpOnly cookie, then redirect to the provider. */
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", publicOrigin(req)));
  const adapter = getProvider(provider);
  const back = (q: string) => NextResponse.redirect(new URL(`/w/connect?${q}`, publicOrigin(req)));
  if (!adapter || !adapter.authorizeUrl) return back(`error=${encodeURIComponent("This provider does not use a redirect flow")}&provider=${provider}`);
  const status = adapter.status();
  if (status !== "ready") return back(`error=${encodeURIComponent(status === "needs_credentials" ? `Set ${adapter.envVars.join(", ")} first` : "Provider unavailable")}&provider=${provider}`);
  const state = randomState();
  const verifier = generateCodeVerifier();
  const redirectUri = redirectUriFor(req, provider);
  await setOAuthTransaction({ provider, state, verifier, redirectUri });
  return NextResponse.redirect(adapter.authorizeUrl(state, verifier, redirectUri));
}
