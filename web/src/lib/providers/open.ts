/**
 * Open sources: pictures and writing anyone may look at without an account or a key.
 *   pictures — Wikimedia Commons (photographs, with credit and licence), Art Institute of Chicago and Cleveland
 *              Museum of Art (artworks)
 *   writing  — Open Library (books), Wikipedia (articles, in Korean for a Korean query)
 * Each returns candidates with where they came from and who made them. Nothing is generated. A source that fails
 * or is slow returns nothing; the others still answer.
 */
import type { EntityCandidate } from "./types";
import { fetchJson } from "./types";

const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
const year = (s: string | undefined | null) => (/(1[0-9]{3}|20[0-9]{2})/.exec(s ?? "")?.[1] ? Number(/(1[0-9]{3}|20[0-9]{2})/.exec(s ?? "")![1]) : undefined);
const quiet = async <T>(p: Promise<T[]>): Promise<T[]> => p.catch(() => []);

/** Art Institute of Chicago: public-domain and other artworks with IIIF images. One request. */
export async function searchArtic(q: string, limit = 6, offset = 0): Promise<EntityCandidate[]> {
  const r = await fetchJson<{ data?: { id: number; title?: string; artist_display?: string; style_titles?: string[]; subject_titles?: string[]; date_display?: string; image_id?: string | null }[] }>(
    `https://api.artic.edu/api/v1/artworks/search?page=${1 + Math.floor(offset / limit)}&q=${encodeURIComponent(q)}&limit=${limit}&fields=id,title,artist_display,date_display,image_id,style_titles,subject_titles`,
    { headers: { "AIC-User-Agent": "ABITUS (personal archive)" } }, // the museum asks API clients to name themselves here
    8000,
    0,
  );
  return (r.data ?? [])
    .filter((a) => a.title && a.image_id)
    .map((a) => ({
      kind: "artwork" as const,
      title: a.title!,
      subtitle: a.artist_display?.split("\n")[0],
      year: year(a.date_display),
      externalIds: { artic: String(a.id) },
      attributes: { artist: a.artist_display?.split("\n")[0] ?? null, date: a.date_display ?? null, credit: "Art Institute of Chicago", source: `https://www.artic.edu/artworks/${a.id}` },
      tags: [...(a.style_titles ?? []), ...(a.subject_titles ?? [])].slice(0, 12),
      coverUrl: `https://www.artic.edu/iiif/2/${a.image_id}/full/600,/0/default.jpg`,
      provider: "artic",
      providerUrl: `https://www.artic.edu/artworks/${a.id}`,
      confidence: 0.6,
    }));
}

interface CommonsPage {
  title: string;
  imageinfo?: { thumburl?: string; descriptionurl?: string; width?: number; height?: number; extmetadata?: Record<string, { value?: string }> }[];
}

/** Wikimedia Commons: photographs and scans, each with its author and licence. One request. */
export async function searchCommons(q: string, limit = 6, offset = 0): Promise<EntityCandidate[]> {
  const r = await fetchJson<{ query?: { pages?: Record<string, CommonsPage> } }>(
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&gsroffset=${offset}&gsrnamespace=6&gsrlimit=${limit}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=640&format=json&origin=*`,
    {},
    8000,
    0,
  );
  const out: EntityCandidate[] = [];
  for (const p of Object.values(r.query?.pages ?? {})) {
    const ii = p.imageinfo?.[0];
    if (!ii?.thumburl || (ii.width ?? 0) < 500) continue;
    const meta = ii.extmetadata ?? {};
    const title = strip(meta.ObjectName?.value ?? "") || p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ");
    const author = strip(meta.Artist?.value ?? "").slice(0, 80) || null;
    const id = p.title.replace(/^File:/, "");
    out.push({
      kind: "image",
      title: title.slice(0, 120),
      subtitle: author ?? undefined,
      year: year(meta.DateTimeOriginal?.value),
      externalIds: { commons: id },
      attributes: { width: ii.width ?? null, height: ii.height ?? null, credit: [author, strip(meta.LicenseShortName?.value ?? "")].filter(Boolean).join(", ") || "Wikimedia Commons", source: ii.descriptionurl ?? null },
      tags: [],
      coverUrl: ii.thumburl,
      provider: "commons",
      providerUrl: ii.descriptionurl,
      confidence: 0.5,
    });
  }
  return out;
}

/** Cleveland Museum of Art, open access (CC0 images). One request. */
export async function searchCleveland(q: string, limit = 6): Promise<EntityCandidate[]> {
  const r = await fetchJson<{ data?: { id: number; title?: string; creation_date?: string; url?: string; creators?: { description?: string }[]; images?: { web?: { url?: string; width?: string; height?: string } } }[] }>(
    `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(q)}&has_image=1&limit=${limit}`,
    {},
    8000,
    0,
  );
  return (r.data ?? [])
    .filter((a) => a.title && a.images?.web?.url)
    .map((a) => {
      const artist = a.creators?.[0]?.description?.replace(/\s*\(.*$/, "") ?? null;
      return {
        kind: "artwork" as const,
        title: a.title!,
        subtitle: artist ?? undefined,
        year: year(a.creation_date),
        externalIds: { cleveland: String(a.id) },
        attributes: { artist, date: a.creation_date ?? null, width: Number(a.images!.web!.width) || null, height: Number(a.images!.web!.height) || null, credit: "Cleveland Museum of Art, CC0", source: a.url ?? null },
        tags: [],
        coverUrl: a.images!.web!.url,
        provider: "cleveland",
        providerUrl: a.url,
        confidence: 0.55,
      };
    });
}

/** Open Library: books by title, author or subject. One request. */
export async function searchOpenLibrary(q: string, limit = 6, offset = 0): Promise<EntityCandidate[]> {
  if (q.trim().length < 3) return []; // the search refuses shorter queries
  const r = await fetchJson<{ docs?: { key: string; title?: string; author_name?: string[]; first_publish_year?: number; cover_i?: number; subject?: string[]; first_sentence?: string[] }[] }>(
    `https://openlibrary.org/search.json?offset=${offset}&q=${encodeURIComponent(q)}&limit=${limit}&fields=key,title,author_name,first_publish_year,cover_i,subject,first_sentence`,
    {},
    8000,
    0,
  );
  return (r.docs ?? [])
    .filter((d) => d.title)
    .map((d) => ({
      kind: "text" as const,
      title: d.title!,
      subtitle: d.author_name?.slice(0, 2).join(", "),
      year: d.first_publish_year,
      externalIds: { openlibrary: d.key.replace("/works/", "") },
      attributes: { author: d.author_name?.[0] ?? null, isBook: true, firstSentence: Array.isArray(d.first_sentence) ? d.first_sentence[0]?.slice(0,250) : undefined, source: `https://openlibrary.org${d.key}` },
      tags: (d.subject ?? []).slice(0, 4),
      coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : undefined,
      provider: "openlibrary",
      providerUrl: `https://openlibrary.org${d.key}`,
      confidence: 0.5,
    }));
}

/** Wikipedia: articles to read, in Korean when the query is Korean. One request. */
export async function searchWikipedia(q: string, limit = 5): Promise<EntityCandidate[]> {
  const lang = /[가-힣]/.test(q) ? "ko" : "en";
  const r = await fetchJson<{ pages?: { id: number; key: string; title: string; excerpt?: string; description?: string | null; thumbnail?: { url?: string } | null }[] }>(
    `https://${lang}.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(q)}&limit=${limit}`,
    {},
    8000,
    0,
  );
  return (r.pages ?? [])
    .filter((p) => p.title && !/disambiguation|동음이의/.test(p.description ?? ""))
    .map((p) => {
      const url = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.key)}`;
      const thumb = p.thumbnail?.url ? (p.thumbnail.url.startsWith("//") ? `https:${p.thumbnail.url}` : p.thumbnail.url).replace(/\/\d+px-/, "/480px-") : undefined;
      return {
        kind: "text" as const,
        title: p.title,
        subtitle: p.description ?? undefined,
        description: strip(p.excerpt ?? "").slice(0, 400) || undefined,
        externalIds: { wikipedia: `${lang}:${p.key}` },
        attributes: { text: strip(p.excerpt ?? "").slice(0, 400), url, source: url, credit: "Wikipedia, CC BY-SA" },
        tags: [],
        coverUrl: thumb,
        provider: "wikipedia",
        providerUrl: url,
        confidence: 0.45,
      };
    });
}

/** Open Access images with an explicit public-domain flag on the object record. */
export async function searchMet(q: string, limit: number): Promise<EntityCandidate[]> {
  const base = "https://collectionapi.metmuseum.org/public/collection";
  const result = await fetchJson<{ objectIDs?: number[] }>(`${base}/v1.1/search?hasImages=true&isPublicDomain=true&q=${encodeURIComponent(q)}&limit=${limit}`, {}, 4500, 0);
  const records = await Promise.allSettled((result.objectIDs ?? []).slice(0, limit).map(id =>
    fetchJson<{ objectID: number; title: string; primaryImageSmall: string; isPublicDomain: boolean; artistDisplayName: string; objectURL: string }>(`${base}/v1/objects/${id}`, {}, 4500, 0)));
  return records.flatMap(record => {
    if (record.status !== "fulfilled") return [];
    const a = record.value;
    if (!a.isPublicDomain || !a.primaryImageSmall || !a.title) return [];
    return [{ kind: "artwork", title: a.title, subtitle: a.artistDisplayName || undefined, externalIds: { met: String(a.objectID) },
      attributes: { credit: "The Metropolitan Museum of Art, CC0", source: a.objectURL }, coverUrl: a.primaryImageSmall,
      provider: "met", providerUrl: a.objectURL, confidence: 0.6 }];
  });
}

/** Pictures for a word from every open source at once; each source gives a few so no one of them fills the answer. */
export async function openPictures(q: string, each = 3): Promise<EntityCandidate[]> {
  const [art, commons, cma, met] = await Promise.all([quiet(searchArtic(q, each + 1)), quiet(searchCommons(q, each + 2)), quiet(searchCleveland(q, each + 1)), quiet(searchMet(q, each))]);
  const out: EntityCandidate[] = [];
  for (let i = 0; i < each; i++) for (const list of [commons, met, art, cma]) if (list[i]) out.push(list[i]);
  return out;
}

/** Writing for a word: books and articles, interleaved. */
export async function openWriting(q: string, each = 3): Promise<EntityCandidate[]> {
  const [books, articles] = await Promise.all([quiet(searchOpenLibrary(q, each + 1)), quiet(searchWikipedia(q, each + 1))]);
  const out: EntityCandidate[] = [];
  for (let i = 0; i < each; i++) for (const list of [books, articles]) if (list[i]) out.push(list[i]);
  return out;
}
