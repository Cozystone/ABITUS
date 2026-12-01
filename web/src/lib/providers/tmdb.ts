/**
 * TMDB (optional, needs TMDB_API_KEY; attribution required by TMDB terms). Returns [] when no key is set so the
 * capture engine falls back to Wikidata for films.
 */
import { fetchJson } from "./types";
import type { EntityCandidate, WorldFact } from "./types";

const BASE = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p/w500";

interface TmdbMovie {
  id: number;
  title: string;
  overview?: string;
  release_date?: string;
  poster_path?: string | null;
  genre_ids?: number[];
  vote_average?: number;
  popularity?: number;
}

const GENRES: Record<number, string> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family",
  14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Science Fiction",
  10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western",
};

export function tmdbEnabled(): boolean {
  return !!process.env.TMDB_API_KEY;
}

export async function searchFilms(query: string, limit = 5): Promise<EntityCandidate[]> {
  const key = process.env.TMDB_API_KEY;
  if (!key) return [];
  const data = await fetchJson<{ results: TmdbMovie[] }>(`${BASE}/search/movie?query=${encodeURIComponent(query)}&include_adult=false&language=en-US&page=1`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const out: EntityCandidate[] = [];
  for (const m of (data.results ?? []).slice(0, limit)) {
    const credits = await fetchJson<{ crew: { job: string; name: string; id: number }[] }>(`${BASE}/movie/${m.id}/credits`, {
      headers: { Authorization: `Bearer ${key}` },
    }).catch(() => ({ crew: [] }));
    const directors = credits.crew.filter((c) => c.job === "Director");
    const facts: WorldFact[] = directors.map((d) => ({ predicate: "directed_by", objectTitle: d.name, objectKind: "person", objectExternalIds: { tmdb_person: String(d.id) } }));
    const genres = (m.genre_ids ?? []).map((g) => GENRES[g]).filter(Boolean);
    for (const g of genres) facts.push({ predicate: "has_genre", objectTitle: g, objectKind: "object" });
    out.push({
      kind: "film",
      title: m.title,
      subtitle: directors.map((d) => d.name).join(", ") || undefined,
      description: m.overview,
      year: m.release_date ? parseInt(m.release_date.slice(0, 4), 10) : undefined,
      externalIds: { tmdb: String(m.id) },
      attributes: { directors: directors.map((d) => d.name), genres, tmdbRating: m.vote_average ?? null },
      tags: genres,
      coverUrl: m.poster_path ? IMG + m.poster_path : undefined,
      provider: "tmdb",
      providerUrl: `https://www.themoviedb.org/movie/${m.id}`,
      confidence: Math.min(1, 0.6 + (m.popularity ?? 0) / 200),
      worldFacts: facts,
    });
  }
  return out;
}
export async function searchScreen(query:string,locale:string):Promise<EntityCandidate[]> {
  const token=process.env.TMDB_API_KEY;
  if(!token)return [];
  type Hit={media_type:"movie"|"tv"|"person";id:number;title?:string;name?:string;original_title?:string;original_name?:string;poster_path?:string;profile_path?:string;overview?:string;first_air_date?:string;release_date?:string};
  const params=new URLSearchParams({query,language:locale==="ko"?"ko-KR":"en-US",include_adult:"false"});
  const headers:Record<string,string>={};
  if(/^[a-f\d]{32}$/i.test(token))params.set("api_key",token);else headers.Authorization="Bearer "+token;
  const r=await fetchJson<{results:Hit[]}>(BASE+"/search/multi?"+params,{headers},4500,0);
  return r.results.slice(0,8).flatMap(h=>{
    const title=h.title||h.name, cover=h.poster_path||h.profile_path;
    if(!title)return [];
    return [{kind:h.media_type==="movie"?"film":h.media_type==="person"?"person":"video",title,description:h.overview,
      year:parseInt(h.release_date||h.first_air_date||"")||undefined,coverUrl:cover?IMG+cover:undefined,provider:"tmdb",providerUrl:"https://www.themoviedb.org/"+h.media_type+"/"+h.id,
      externalIds:{[h.media_type==="movie"?"tmdb":"tmdb_"+h.media_type]:String(h.id)},attributes:{mediaType:h.media_type},tags:[h.original_title||h.original_name||title],confidence:0.8}];
  });
}
