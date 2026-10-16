import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getProvider, saveConnection } from "@/lib/connect";
import { clearOAuthTransaction, publicOrigin, readOAuthTransaction } from "@/lib/connect/oauth-cookie";

/** Provider redirect target: validate state, exchange the code (PKCE), store encrypted tokens, go back to the page. */
export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const url = new URL(req.url);
  const origin = publicOrigin(req);
  const back = (q: string) => NextResponse.redirect(new URL(`/w/connect?${q}`, origin));
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", origin));
  const adapter = getProvider(provider);
  if (!adapter?.exchangeCode) return back(`error=${encodeURIComponent("Unknown provider")}&provider=${provider}`);
  const tx = await readOAuthTransaction(provider);
  await clearOAuthTransaction();
  const err = url.searchParams.get("error");
  if (err) return back(`error=${encodeURIComponent(`${adapter.label}: ${url.searchParams.get("error_description") ?? err}`)}&provider=${provider}`);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!tx || !code || !state || state !== tx.state) return back(`error=${encodeURIComponent("Authorization state mismatch or expired (10 min). Try again.")}&provider=${provider}`);
  try {
    const tokens = await adapter.exchangeCode(code, tx.verifier, tx.redirectUri);
    await saveConnection(user.workspaceId, provider, tokens);
  } catch (e) {
    return back(`error=${encodeURIComponent(`${adapter.label}: ${(e as Error).message.slice(0, 200)}`)}&provider=${provider}`);
  }
  return back(`connected=${provider}`);
}
