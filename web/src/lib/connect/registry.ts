/** Provider registry: the real adapters plus the mock one when MOTIVE_MOCK_OAUTH=1. Pure (no DB). */
import type { ProviderAdapter, ProviderId } from "./types";
import { spotify } from "./providers/spotify";
import { youtube } from "./providers/youtube";
import { googlephotos } from "./providers/googlephotos";
import { pinterest } from "./providers/pinterest";
import { applemusic } from "./providers/applemusic";
import { mock, MOCK_ENABLED } from "./providers/mock";

export function listProviders(): ProviderAdapter[] {
  const base = [spotify, youtube, googlephotos, pinterest, applemusic];
  return MOCK_ENABLED() ? [...base, mock] : base;
}

export function getProvider(id: string): ProviderAdapter | null {
  return listProviders().find((p) => p.id === id) ?? null;
}

export function isProviderId(id: string): id is ProviderId {
  return !!getProvider(id);
}

/** Services that have no official read path; listed on the page so the state is honest. */
export const UNSUPPORTED_SOURCES = [
  { id: "instagram", label: "Instagram", reasonKo: "저장한 게시물을 읽는 공식 API가 없음 (Basic Display API 2024-12 종료). Meta '내 정보 다운로드' 파일 가져오기만 가능." },
  { id: "chatgpt-memory", label: "ChatGPT memory", reasonKo: "메모리를 읽는 API가 없음. 데이터 내보내기 ZIP의 conversations.json만 가져올 수 있음 (파서 예정)." },
] as const;
