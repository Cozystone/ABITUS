/**
 * YouTube as a source of things to choose from: through the person's own connected account when there is one
 * (scope youtube.readonly), otherwise with the project's API key (YOUTUBE_API_KEY), so no account is needed.
 * The engine decides what to ask for (a channel they keep from, a word that runs through what they keep); this only
 * asks. search.list costs 100 quota units of the project's 10,000 a day, so answers are remembered for six hours.
 */
import "server-only";
import { getValidTokens } from "@/lib/connect/accounts";
import { providerJson } from "@/lib/connect/types";
import type { EntityCandidate } from "./types";

const API = "https://www.googleapis.com/youtube/v3";
const TTL = 6 * 3600_000;
const cache = new Map<string, { at: number; items: EntityCandidate[] }>();

interface YtSearchItem {
  id?: { videoId?: string };
  snippet?: { title?: string; description?: string; channelTitle?: string; channelId?: string; publishedAt?: string; thumbnails?: { high?: { url: string }; medium?: { url: string }; default?: { url: string } } };
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export function searchItemToCandidate(it: YtSearchItem): EntityCandidate | null {
  const id = it.id?.videoId;
  const title = it.snippet?.title ? decode(it.snippet.title).trim() : "";
  if (!id || !title) return null;
  const th = it.snippet?.thumbnails;
  return {
    kind: "video",
    title,
    subtitle: it.snippet?.channelTitle ? decode(it.snippet.channelTitle) : undefined,
    description: it.snippet?.description ? decode(it.snippet.description).slice(0, 500) : undefined,
    year: /^(\d{4})/.test(it.snippet?.publishedAt ?? "") ? Number(it.snippet!.publishedAt!.slice(0, 4)) : undefined,
    externalIds: { youtube: id },
    attributes: { channel: it.snippet?.channelTitle ?? null, channelId: it.snippet?.channelId ?? null, videoPublishedAt: it.snippet?.publishedAt ?? null },
    tags: [],
    coverUrl: th?.high?.url ?? th?.medium?.url ?? th?.default?.url,
    provider: "youtube",
    providerUrl: `https://www.youtube.com/watch?v=${id}`,
    confidence: 0.6,
  };
}

/** Whether videos can be asked for: the person connected YouTube, or the project has a key of its own. */
export async function youtubeConnected(workspaceId: string): Promise<boolean> {
  if (process.env.YOUTUBE_API_KEY) return true;
  try {
    await getValidTokens(workspaceId, "youtube");
    return true;
  } catch {
    return false;
  }
}

/**
 * Videos for a query, or the newest videos of one channel. Returns [] when YouTube is not connected.
 * A channel is listed by date, never by view count.
 */
export async function searchYouTube(workspaceId: string, ask: { q?: string; channelId?: string }, limit = 8): Promise<EntityCandidate[]> {
  const key = `${workspaceId}|${ask.channelId ?? ""}|${(ask.q ?? "").toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.items;
  // the person's own connection when there is one; otherwise the project's key, so videos show without an account
  let token: string | null = null;
  try {
    token = (await getValidTokens(workspaceId, "youtube")).tokens.accessToken;
  } catch {
    token = null;
  }
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!token && !apiKey) return [];
  const params = new URLSearchParams({ part: "snippet", type: "video", maxResults: String(Math.min(25, limit)), safeSearch: "moderate" });
  if (ask.channelId) {
    params.set("channelId", ask.channelId);
    params.set("order", "date");
  }
  if (ask.q) params.set("q", ask.q);
  if (!token) params.set("key", apiKey!);
  const r = await providerJson<{ items?: YtSearchItem[] }>(`${API}/search?${params}`, token ? { headers: { Authorization: `Bearer ${token}` } } : {});
  const items = (r.items ?? []).map(searchItemToCandidate).filter((c): c is EntityCandidate => !!c);
  cache.set(key, { at: Date.now(), items });
  return items;
}
