import { withUser, ApiError } from "@/lib/api";
import { searchMusic, searchWikidata, searchFilms, tmdbEnabled } from "@/lib/providers";
import { openPictures, openWriting } from "@/lib/providers/open";
import { catalogTile } from "@/lib/palette";

export async function GET(req: Request) {
  return withUser(async () => {
    const p = new URL(req.url).searchParams;
    const q = (p.get("q") || "").trim();
    if (!q || q.length > 200) throw new ApiError(400, "검색어를 확인하세요.");
    const source = p.get("source");
    const results = source === "images" ? await openPictures(q, 3) : source === "music" ? await searchMusic(q, 4) :
      source === "reading" ? await openWriting(q, 4) : source === "works" ? (await Promise.allSettled([
        searchWikidata(q, 8), tmdbEnabled() ? searchFilms(q, 4) : Promise.resolve([])
      ])).flatMap(r => r.status === "fulfilled" ? r.value : []) : null;
    if (!results) throw new ApiError(400, "Unknown collection");
    return { items:results.map(catalogTile) };
  });
}
