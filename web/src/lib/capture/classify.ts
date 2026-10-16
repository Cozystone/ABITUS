/**
 * Universal Capture — input classification (pure, tested).
 * Decides what a raw user input is and which providers to ask. Deterministic rules; the user can always override the hint.
 */
import type { EntityKind } from "@/lib/db/schema";

export type InputClass =
  | { type: "url"; url: string }
  | { type: "quote"; text: string; author?: string }
  | { type: "text"; text: string }
  | { type: "lookup"; query: string; hint: EntityKind | "any" };

const KIND_HINT: Record<string, EntityKind> = {
  film: "film", movie: "film", 영화: "film",
  song: "music", track: "music", music: "music", 음악: "music", 노래: "music",
  album: "album", 앨범: "album",
  artist: "artist", band: "artist", musician: "artist", 아티스트: "artist",
  person: "person", 인물: "person", designer: "person", architect: "person",
  place: "place", café: "place", cafe: "place", 장소: "place", 카페: "place", city: "place",
  object: "object", chair: "object", lamp: "object", 사물: "object", 의자: "object",
  brand: "brand", 브랜드: "brand",
  artwork: "artwork", painting: "artwork", 작품: "artwork",
  food: "food", dish: "food", 음식: "food",
  book: "object",
};

export function classifyInput(raw: string, explicitKind?: EntityKind | "any"): InputClass {
  const text = raw.trim();
  if (/^https?:\/\/\S+$/i.test(text)) return { type: "url", url: text };
  const prefix = /^(\w+|[가-힣]+)\s*:\s*([\s\S]+)$/.exec(text);
  if (prefix && KIND_HINT[prefix[1].toLowerCase()]) {
    return { type: "lookup", query: prefix[2].trim(), hint: KIND_HINT[prefix[1].toLowerCase()] };
  }
  if (explicitKind && explicitKind !== "any" && explicitKind !== "text" && explicitKind !== "note") {
    return { type: "lookup", query: text, hint: explicitKind };
  }
  const quote = /^["“「]([\s\S]+?)["”」]\s*(?:[—–-]\s*([\s\S]+))?$/.exec(text);
  if (quote) return { type: "quote", text: quote[1].trim(), author: quote[2]?.trim() };
  if (text.length > 140 || /\n/.test(text)) return { type: "text", text };
  if (explicitKind === "text") return { type: "text", text };
  return { type: "lookup", query: text, hint: "any" };
}

export const KIND_LABEL: Record<EntityKind, string> = {
  image: "Image", text: "Text", url: "Link", film: "Film", music: "Music", album: "Album", artist: "Artist", person: "Person",
  place: "Place", object: "Object", brand: "Brand", artwork: "Artwork", video: "Video", experience: "Experience", note: "Note", food: "Food",
};
