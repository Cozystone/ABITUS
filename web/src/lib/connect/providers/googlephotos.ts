/**
 * Google Photos adapter: Picker API only (the Library API stopped exposing user-created content to third parties on
 * 2025-03-31). OAuth with scope photospicker.mediaitems.readonly, then one picker *session* per import: the user picks
 * photos in Google's UI, the server lists the picked media items and downloads each one with "=d" and an
 * Authorization header. There is no library-wide read and this adapter never attempts one.
 * Shapes follow developers.google.com/photos/picker/reference/rest.
 */
import type { EntityCandidate } from "@/lib/providers/types";
import { envPresent, providerJson, type FetchLibraryResult, type OAuthTokens, type ProviderAdapter } from "../types";
import { GOOGLE_ENV, googleAuthorizeUrl, googleExchange, googleRefresh, googleRevoke } from "./youtube";

const SCOPES = ["https://www.googleapis.com/auth/photospicker.mediaitems.readonly"];
const PICKER = "https://photospicker.googleapis.com/v1";
export const PROVIDER = "import:googlephotos";

export interface PickerSession {
  id: string;
  pickerUri: string;
  pollingConfig?: { pollInterval?: string; timeoutIn?: string };
  mediaItemsSet?: boolean;
  expireTime?: string;
}
export interface PickedMediaItem {
  id: string;
  createTime?: string;
  type?: "PHOTO" | "VIDEO" | "TYPE_UNSPECIFIED";
  mediaFile?: {
    baseUrl: string;
    mimeType?: string;
    filename?: string;
    mediaFileMetadata?: { width?: number; height?: number; cameraMake?: string; cameraModel?: string };
  };
}

/** Pure mapping of a picked photo to the entity candidate shape (file keys are added after storeImage). */
export function pickedItemToCandidate(item: PickedMediaItem): EntityCandidate | null {
  if (item.type === "VIDEO" || !item.mediaFile?.baseUrl) return null;
  const name = item.mediaFile.filename?.replace(/\.[a-z0-9]+$/i, "") || "Photo";
  const meta = item.mediaFile.mediaFileMetadata ?? {};
  return {
    kind: "image",
    title: name,
    externalIds: { googlephotos: item.id },
    attributes: {
      mime: item.mediaFile.mimeType ?? null,
      width: meta.width ?? null,
      height: meta.height ?? null,
      camera: [meta.cameraMake, meta.cameraModel].filter(Boolean).join(" ") || null,
      takenAt: item.createTime ?? null,
      pickedFrom: "Google Photos picker",
    },
    tags: [],
    provider: PROVIDER,
    confidence: 1,
  };
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

export async function createPickerSession(accessToken: string): Promise<PickerSession> {
  return providerJson<PickerSession>(`${PICKER}/sessions`, { method: "POST", headers: { ...auth(accessToken), "Content-Type": "application/json" }, body: "{}" });
}

export async function getPickerSession(accessToken: string, id: string): Promise<PickerSession> {
  return providerJson<PickerSession>(`${PICKER}/sessions/${encodeURIComponent(id)}`, { headers: auth(accessToken) });
}

export async function deletePickerSession(accessToken: string, id: string): Promise<void> {
  await fetch(`${PICKER}/sessions/${encodeURIComponent(id)}`, { method: "DELETE", headers: auth(accessToken) }).catch(() => undefined);
}

export async function listPickedMediaItems(accessToken: string, sessionId: string, maxPages = 5): Promise<PickedMediaItem[]> {
  const items: PickedMediaItem[] = [];
  let pageToken: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const r = await providerJson<{ mediaItems?: PickedMediaItem[]; nextPageToken?: string }>(`${PICKER}/mediaItems?sessionId=${encodeURIComponent(sessionId)}&pageSize=100${pageToken ? `&pageToken=${pageToken}` : ""}`, { headers: auth(accessToken) });
    items.push(...(r.mediaItems ?? []));
    if (!r.nextPageToken) break;
    pageToken = r.nextPageToken;
  }
  return items;
}

/** Download the original bytes: baseUrl + "=d"; the Authorization header is mandatory for picker base URLs. */
export async function downloadPickedBytes(accessToken: string, baseUrl: string, maxBytes = 25 * 1024 * 1024): Promise<Buffer> {
  const res = await fetch(`${baseUrl}=d`, { headers: auth(accessToken) });
  if (!res.ok) throw new Error(`${res.status} downloading media item`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error("Photo exceeds 25 MB limit");
  return buf;
}

export const googlephotos: ProviderAdapter = {
  id: "googlephotos",
  label: "Google Photos",
  authKind: "picker",
  envVars: GOOGLE_ENV,
  scopes: SCOPES,
  externalIdKey: "googlephotos",
  limitsKo: "Picker API만 허용: 사용자가 Google 화면에서 고른 사진만 가져옴. 라이브러리 전체 읽기는 Google 정책상 불가.",
  docsUrl: "https://developers.google.com/photos/picker/guides/get-started-picker",
  status: () => (envPresent(GOOGLE_ENV) ? "ready" : "needs_credentials"),
  authorizeUrl: (state, verifier, redirectUri) => googleAuthorizeUrl(SCOPES, state, verifier, redirectUri),
  async exchangeCode(code, verifier, redirectUri) {
    const tokens = await googleExchange(code, verifier, redirectUri);
    return { ...tokens, displayName: "Google Photos" };
  },
  refresh: googleRefresh,
  revoke: googleRevoke,
  async fetchLibrary(): Promise<FetchLibraryResult> {
    // Library-wide reads are not permitted; imports happen through picker sessions (see /api/connect/googlephotos/picker).
    return { candidates: [], stats: { note: "picker-only" } };
  },
};

export type { OAuthTokens };
