/** Connected accounts (Track B): registry + status view used by the API and the /w/connect page. */
import "server-only";
import { accountView, listAccounts, type AccountView } from "./accounts";
import { listProviders, UNSUPPORTED_SOURCES } from "./registry";
import type { AuthKind, ProviderStatus } from "./types";

export type CardStatus = ProviderStatus | "connected" | "expired" | "revoked" | "error";

export interface ProviderCard {
  id: string;
  label: string;
  authKind: AuthKind | "none";
  /** Real state for this workspace. */
  status: CardStatus;
  envVars: string[];
  scopes: string[];
  limitsKo: string;
  docsUrl: string | null;
  reasonKo: string | null;
  account: AccountView | null;
}

export async function providerCards(workspaceId: string): Promise<ProviderCard[]> {
  const accounts = await listAccounts(workspaceId);
  const byProvider = new Map(accounts.map((a) => [a.provider, a]));
  const cards: ProviderCard[] = listProviders().map((p) => {
    const base = p.status();
    const acc = byProvider.get(p.id);
    let status: CardStatus = base;
    if (base === "ready" && acc) status = acc.status === "connected" ? "connected" : acc.status;
    return {
      id: p.id,
      label: p.label,
      authKind: p.authKind,
      status,
      envVars: p.envVars,
      scopes: p.scopes,
      limitsKo: p.limitsKo,
      docsUrl: p.docsUrl ?? null,
      reasonKo: base === "unsupported" ? (p.unsupportedReason ?? null) : null,
      account: acc ? accountView(acc) : null,
    };
  });
  for (const u of UNSUPPORTED_SOURCES) cards.push({ id: u.id, label: u.label, authKind: "none", status: "unsupported", envVars: [], scopes: [], limitsKo: "", docsUrl: null, reasonKo: u.reasonKo, account: null });
  return cards;
}

export { accountView, listAccounts, getAccount, saveConnection, getValidTokens, disconnectAccount, patchMeta } from "./accounts";
export { listProviders, getProvider, isProviderId } from "./registry";
export { runSync } from "./sync";
export type { AccountView } from "./accounts";
