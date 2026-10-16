/**
 * MusicBrainz (https://musicbrainz.org/doc/MusicBrainz_API): free, no key, ≤1 request/second, UA required.
 * Cover art from the Cover Art Archive (public). Both are CC0/ODbL data — attribution kept in `provider`.
 */
import { fetchJson, rateLimit } from "./types";
import type { EntityCandidate, WorldFact } from "./types";

const MB = "https://musicbrainz.org/ws/2";

interface MbArtistCredit {
  name: string;
  artist: { id: string; name: string };
}
interface MbRecording {
  id: string;
  title: string;
  length?: number;
  score?: number;
  "first-release-date"?: string;
  "artist-credit"?: MbArtistCredit[];
  releases?: { id: string; title: string; date?: string; "release-group"?: { id: string; "primary-type"?: string } }[];
  tags?: { name: string; count: number }[];
}
interface MbReleaseGroup {
  id: string;
  title: string;
  "primary-type"?: string;
  "first-release-date"?: string;
  score?: number;
  "artist-credit"?: MbArtistCredit[];
  tags?: { name: string; count: number }[];
}
interface MbArtist {
  id: string;
  name: string;
  type?: string;
  country?: string;
  disambiguation?: string;
  score?: number;
  "life-span"?: { begin?: string; end?: string };
  tags?: { name: string; count: number }[];
}

function year(d?: string): number | undefined {
  const y = d ? parseInt(d.slice(0, 4), 10) : NaN;
  return Number.isFinite(y) ? y : undefined;
}

function topTags(tags?: { name: string; count: number }[], n = 6): string[] {
  return (tags ?? [])
    .slice()
    .sort((a, b) => b.count - a.count)
    .slice(0, n)
    .map((t) => t.name);
}

/** Release groups (albums) by an artist MBID — graph adjacency for the discovery engine. */
export async function releaseGroupsByArtist(artistMbid: string, limit = 6): Promise<EntityCandidate[]> {
  await rateLimit("musicbrainz.org", 1100);
  const data = await fetchJson<{ "release-groups": MbReleaseGroup[] }>(`${MB}/release-group?artist=${encodeURIComponent(artistMbid)}&type=album&limit=${limit}&fmt=json`);
  return (data["release-groups"] ?? []).map((g) => ({
    kind: "album" as const,
    title: g.title,
    subtitle: g["artist-credit"]?.map((a) => a.name).join(", "),
    year: year(g["first-release-date"]),
    externalIds: { musicbrainz_release_group: g.id },
    attributes: { primaryType: g["primary-type"] ?? null },
    tags: topTags(g.tags),
    coverUrl: `https://coverartarchive.org/release-group/${g.id}/front-250`,
    provider: "musicbrainz",
    providerUrl: `https://musicbrainz.org/release-group/${g.id}`,
    confidence: 0.85,
    worldFacts: [{ predicate: "created_by", objectTitle: "", objectKind: "artist" as const, objectExternalIds: { musicbrainz: artistMbid } }],
  }));
}

export async function searchMusic(query: string, limit = 5): Promise<EntityCandidate[]> {
  const q = encodeURIComponent(query);
  // Strictly sequential (MusicBrainz allows ~1 req/s) and partial-failure tolerant: a 503 on one
  // sub-query must not discard the others' results.
  const settled = await Promise.allSettled([
    (async () => {
      await rateLimit("musicbrainz.org", 1100);
      return fetchJson<{ recordings: MbRecording[] }>(`${MB}/recording?query=${q}&limit=${limit}&fmt=json`);
    })(),
    (async () => {
      await rateLimit("musicbrainz.org", 1100);
      return fetchJson<{ "release-groups": MbReleaseGroup[] }>(`${MB}/release-group?query=${q}&limit=${limit}&fmt=json`);
    })(),
    (async () => {
      await rateLimit("musicbrainz.org", 1100);
      return fetchJson<{ artists: MbArtist[] }>(`${MB}/artist?query=${q}&limit=3&fmt=json`);
    })(),
  ]);
  const failures = settled.filter((s): s is PromiseRejectedResult => s.status === "rejected");
  if (failures.length === settled.length) throw failures[0].reason;
  const rec = settled[0].status === "fulfilled" ? settled[0].value : { recordings: [] };
  const rg = settled[1].status === "fulfilled" ? settled[1].value : { "release-groups": [] };
  const art = settled[2].status === "fulfilled" ? settled[2].value : { artists: [] };
  const out: EntityCandidate[] = [];
  for (const r of rec.recordings ?? []) {
    const artist = r["artist-credit"]?.map((a) => a.name).join(", ");
    const release = r.releases?.[0];
    const facts: WorldFact[] = [];
    for (const a of r["artist-credit"] ?? []) facts.push({ predicate: "performed_by", objectTitle: a.artist.name, objectKind: "artist", objectExternalIds: { musicbrainz: a.artist.id } });
    if (release) facts.push({ predicate: "appears_on", objectTitle: release.title, objectKind: "album", objectExternalIds: { musicbrainz_release: release.id } });
    for (const t of topTags(r.tags, 3)) facts.push({ predicate: "has_genre", objectTitle: t, objectKind: "object" });
    out.push({
      kind: "music",
      title: r.title,
      subtitle: artist,
      year: year(r["first-release-date"] ?? release?.date),
      externalIds: { musicbrainz: r.id },
      attributes: { artist, durationMs: r.length ?? null, release: release?.title ?? null, releaseId: release?.id ?? null },
      tags: topTags(r.tags),
      coverUrl: release ? `https://coverartarchive.org/release/${release.id}/front-250` : undefined,
      provider: "musicbrainz",
      providerUrl: `https://musicbrainz.org/recording/${r.id}`,
      confidence: Math.min(1, (r.score ?? 50) / 100),
      worldFacts: facts,
    });
  }
  for (const g of rg["release-groups"] ?? []) {
    const artist = g["artist-credit"]?.map((a) => a.name).join(", ");
    const facts: WorldFact[] = [];
    for (const a of g["artist-credit"] ?? []) facts.push({ predicate: "created_by", objectTitle: a.artist.name, objectKind: "artist", objectExternalIds: { musicbrainz: a.artist.id } });
    for (const t of topTags(g.tags, 3)) facts.push({ predicate: "has_genre", objectTitle: t, objectKind: "object" });
    out.push({
      kind: "album",
      title: g.title,
      subtitle: artist,
      year: year(g["first-release-date"]),
      externalIds: { musicbrainz_release_group: g.id },
      attributes: { artist, primaryType: g["primary-type"] ?? null },
      tags: topTags(g.tags),
      coverUrl: `https://coverartarchive.org/release-group/${g.id}/front-250`,
      provider: "musicbrainz",
      providerUrl: `https://musicbrainz.org/release-group/${g.id}`,
      confidence: Math.min(1, (g.score ?? 50) / 100),
      worldFacts: facts,
    });
  }
  for (const a of art.artists ?? []) {
    out.push({
      kind: "artist",
      title: a.name,
      subtitle: [a.type, a.country, a.disambiguation].filter(Boolean).join(" · "),
      year: year(a["life-span"]?.begin),
      externalIds: { musicbrainz: a.id },
      attributes: { artistType: a.type ?? null, country: a.country ?? null, activeFrom: a["life-span"]?.begin ?? null, activeTo: a["life-span"]?.end ?? null },
      tags: topTags(a.tags),
      provider: "musicbrainz",
      providerUrl: `https://musicbrainz.org/artist/${a.id}`,
      confidence: Math.min(1, (a.score ?? 50) / 100),
      worldFacts: topTags(a.tags, 3).map((t) => ({ predicate: "has_genre", objectTitle: t, objectKind: "object" as const })),
    });
  }
  return out.sort((x, y) => y.confidence - x.confidence).slice(0, limit * 2);
}
