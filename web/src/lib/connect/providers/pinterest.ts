/**
 * Pinterest API v5 adapter (OAuth 2.0 authorization code; Pinterest does not document PKCE, so only `state` protects
 * the flow). Reads the user's boards and pins. Trial access: business account to register, ~1,000 requests/day,
 * Standard access needs a review with a demo video. Shapes follow developers.pinterest.com/docs/api/v5.
 */
import type { EntityCandidate } from "@/lib/providers/types";
import { basicAuth, envPresent, form, providerJson, type FetchLibraryResult, type OAuthTokens, type ProviderAdapter } from "../types";

const ENV = ["PINTEREST_CLIENT_ID", "PINTEREST_CLIENT_SECRET"];
const SCOPES = ["boards:read", "pins:read", "user_accounts:read"];
const API = "https://api.pinterest.com/v5";
const MAX_BOARDS = 20;
const PAGES_PER_BOARD = 4;
const PROVIDER = "import:pinterest";

export interface PinBoard {
  id: string;
  name: string;
  description?: string;
  pin_count?: number;
  privacy?: string;
}
export interface Pin {
  id: string;
  created_at?: string;
  title?: string | null;
  description?: string | null;
  link?: string | null;
  board_id?: string;
  dominant_color?: string | null;
  alt_text?: string | null;
  media?: { media_type?: string; images?: Record<string, { url: string; width?: number; height?: number }> };
}
interface PinPage<T> {
  items: T[];
  bookmark?: string | null;
}

export function pinImageUrl(pin: Pin): string | undefined {
  const imgs = pin.media?.images ?? {};
  const prefer = ["1200x", "600x315", "originals", "400x300", "150x150"];
  for (const k of prefer) if (imgs[k]?.url) return imgs[k].url;
  const first = Object.values(imgs)[0];
  return first?.url;
}

export function pinToCandidate(pin: Pin, board: { id: string; name: string }): EntityCandidate | null {
  const image = pinImageUrl(pin);
  const link = pin.link && /^https?:\/\//i.test(pin.link) ? pin.link : undefined;
  const title = (pin.title ?? "").trim() || (pin.description ?? "").trim().split("\n")[0].slice(0, 120) || (pin.alt_text ?? "").trim().slice(0, 120) || (link ? link : "Pin");
  if (!image && !link) return null;
  const isUrl = !!link;
  return {
    kind: isUrl ? "url" : "image",
    title,
    description: (pin.description ?? "").trim() || undefined,
    externalIds: { pinterest: pin.id, ...(link ? { url: link } : {}) },
    attributes: {
      ...(link ? { url: link } : {}),
      board: board.name,
      boardId: board.id,
      savedAt: pin.created_at ?? null,
      dominantColor: pin.dominant_color ?? null,
      altText: pin.alt_text ?? null,
      pinImage: image ?? null,
    },
    tags: [board.name],
    coverUrl: image,
    provider: PROVIDER,
    providerUrl: `https://www.pinterest.com/pin/${pin.id}/`,
    confidence: 0.9,
  };
}

export function normalizePinterestLibrary(boards: { board: PinBoard; pins: Pin[] }[]): EntityCandidate[] {
  const out: EntityCandidate[] = [];
  const seen = new Set<string>();
  for (const b of boards)
    for (const p of b.pins) {
      const c = pinToCandidate(p, { id: b.board.id, name: b.board.name });
      if (!c || seen.has(c.externalIds.pinterest)) continue;
      seen.add(c.externalIds.pinterest);
      out.push(c);
    }
  return out;
}

async function tokenRequest(body: Record<string, string>): Promise<OAuthTokens> {
  const r = await providerJson<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }>(`${API}/oauth/token`, {
    method: "POST",
    headers: { Authorization: basicAuth(process.env.PINTEREST_CLIENT_ID!, process.env.PINTEREST_CLIENT_SECRET!), "Content-Type": "application/x-www-form-urlencoded" },
    body: form(body),
  });
  return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresAt: Date.now() + r.expires_in * 1000, scopes: r.scope?.split(/[ ,]/) };
}

async function page<T>(url: string, token: string, maxPages: number): Promise<T[]> {
  const items: T[] = [];
  let bookmark: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const r = await providerJson<PinPage<T>>(`${url}${bookmark ? `&bookmark=${encodeURIComponent(bookmark)}` : ""}`, { headers: { Authorization: `Bearer ${token}` } });
    items.push(...(r.items ?? []));
    if (!r.bookmark) break;
    bookmark = r.bookmark;
  }
  return items;
}

export const pinterest: ProviderAdapter = {
  id: "pinterest",
  label: "Pinterest",
  authKind: "oauth",
  envVars: ENV,
  scopes: SCOPES,
  externalIdKey: "pinterest",
  limitsKo: "Trial 액세스: 비즈니스 계정으로 앱 등록, 하루 약 1,000 요청. Standard 액세스는 데모 영상 심사 필요.",
  docsUrl: "https://developers.pinterest.com/docs/api/v5/",
  status: () => (envPresent(ENV) ? "ready" : "needs_credentials"),
  authorizeUrl(state, _verifier, redirectUri) {
    const u = new URL("https://www.pinterest.com/oauth/");
    u.search = form({ client_id: process.env.PINTEREST_CLIENT_ID!, redirect_uri: redirectUri, response_type: "code", scope: SCOPES.join(","), state });
    return u.toString();
  },
  async exchangeCode(code, _verifier, redirectUri) {
    const tokens = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
    const me = await providerJson<{ username?: string; id?: string }>(`${API}/user_account`, { headers: { Authorization: `Bearer ${tokens.accessToken}` } }).catch(() => ({}) as { username?: string; id?: string });
    return { ...tokens, externalUserId: me.id ?? me.username, displayName: me.username ?? "Pinterest" };
  },
  async refresh(tokens) {
    if (!tokens.refreshToken) throw new Error("No refresh token");
    const next = await tokenRequest({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
    return { ...tokens, ...next, refreshToken: next.refreshToken ?? tokens.refreshToken };
  },
  async fetchLibrary(tokens): Promise<FetchLibraryResult> {
    const t = tokens.accessToken;
    const boards = (await page<PinBoard>(`${API}/boards?page_size=25`, t, 2)).slice(0, MAX_BOARDS);
    const all: { board: PinBoard; pins: Pin[] }[] = [];
    for (const b of boards) all.push({ board: b, pins: await page<Pin>(`${API}/boards/${b.id}/pins?page_size=50`, t, PAGES_PER_BOARD) });
    const candidates = normalizePinterestLibrary(all);
    return { candidates, stats: { boards: boards.length, pins: all.reduce((n, b) => n + b.pins.length, 0) } };
  },
  // Pinterest has no revocation endpoint in v5; the user removes the app under Settings > Security > Connected apps.
};
