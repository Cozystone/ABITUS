/**
 * Sample world shown only when an archive is empty. Never written to the database; dismissible; kept apart from
 * personal data by the `sample: true` flag. Content is public-domain / descriptive text, no third-party images.
 */
import type { CardEntity } from "@/components/gallery/MediaCard";

const now = new Date();

export const SAMPLE_ENTITIES: CardEntity[] = [
  { id: "sample_quote", kind: "text", title: "Less, but better.", subtitle: "Dieter Rams", description: null, year: null, coverUrl: null, attributes: { text: "Less, but better.", author: "Dieter Rams", isQuote: true }, tags: ["design"], createdAt: now, sample: true },
  { id: "sample_film", kind: "film", title: "In the Mood for Love", subtitle: "Wong Kar-wai · 2000", description: "Slow corridors, rain, a cheongsam for every day.", year: 2000, coverUrl: null, attributes: { directed_by: ["Wong Kar-wai"] }, tags: ["romance", "Hong Kong"], createdAt: now, sample: true },
  { id: "sample_music", kind: "album", title: "Journey in Satchidananda", subtitle: "Alice Coltrane", description: null, year: 1971, coverUrl: null, attributes: {}, tags: ["spiritual jazz", "harp"], createdAt: now, sample: true },
  { id: "sample_place", kind: "place", title: "Barbican Estate", subtitle: "London · concrete, gardens, a lake", description: null, year: 1982, coverUrl: null, attributes: { architectural_style: ["Brutalism"] }, tags: ["brutalism"], createdAt: now, sample: true },
  { id: "sample_object", kind: "object", title: "A chipped enamel mug", subtitle: "the one you always reach for", description: null, year: null, coverUrl: null, attributes: {}, tags: ["everyday"], createdAt: now, sample: true },
  { id: "sample_experience", kind: "experience", title: "Sunday, 7am, the empty market", subtitle: null, description: "Walked the market before the stalls opened. The quiet felt like a room I owned.", year: null, coverUrl: null, attributes: { text: "Walked the market before the stalls opened. The quiet felt like a room I owned." }, tags: ["morning"], createdAt: now, sample: true },
  { id: "sample_note", kind: "note", title: "Why do I keep photographing stairwells?", subtitle: null, description: null, year: null, coverUrl: null, attributes: { text: "Why do I keep photographing stairwells? Concrete, light from above, nobody in them." }, tags: [], createdAt: now, sample: true },
  { id: "sample_artist", kind: "artist", title: "坂本龍一", subtitle: "composer, pianist", description: null, year: 1952, coverUrl: null, attributes: {}, tags: ["ambient", "film score"], createdAt: now, sample: true },
];

export const SAMPLE_DISMISS_KEY = "motive.samples.dismissed";
