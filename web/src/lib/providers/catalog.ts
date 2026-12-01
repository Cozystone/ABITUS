import { fetchJson, type EntityCandidate } from "./types";

export async function internationalTitle(query: string) {
  if (!/[가-힣]/.test(query)) return query;
  const params = new URLSearchParams({action:"query",prop:"langlinks",lllang:"en",titles:query,redirects:"1",format:"json",formatversion:"2"});
  const data = await fetchJson<{query?:{pages?:{langlinks?:{title:string}[]}[]}}>(
    "https://ko.wikipedia.org/w/api.php?"+params,{next:{revalidate:86400}} as RequestInit,2200,0
  ).catch(()=>null);
  return data?.query?.pages?.[0]?.langlinks?.[0]?.title || query;
}

interface Track {
  id:number;title:string;link:string;
  artist:{id:number;name:string;picture_big?:string;link:string};
  album:{id:number;title:string;cover_big?:string};
}
export async function catalogMusic(query:string):Promise<EntityCandidate[]> {
  const response=await fetchJson<{data?:Track[]}>("https://api.deezer.com/search?limit=12&q="+encodeURIComponent(query),{},4500,0);
  const tracks=response.data??[], out:EntityCandidate[]=[];
  const artist=tracks.find(t=>t.artist.name.toLowerCase()===query.toLowerCase())?.artist;
  if(artist) out.push({kind:"artist",title:artist.name,coverUrl:artist.picture_big,providerUrl:artist.link,
    provider:"deezer",externalIds:{deezer_artist:String(artist.id)},attributes:{},confidence:1});
  for(const t of tracks) {
    out.push({kind:"music",title:t.title,subtitle:t.artist.name,coverUrl:t.album.cover_big,providerUrl:t.link,
      provider:"deezer",externalIds:{deezer_track:String(t.id)},attributes:{artist:t.artist.name,album:t.album.title},confidence:0.9});
  }
  return out;
}

export async function archiveVideos(term:string):Promise<EntityCandidate[]> {
  const literal=term.replace(/[^\p{L}\p{N} -]/gu," ").trim();
  if(!literal)return [];
  const params=new URLSearchParams({q:'mediatype:movies AND title:"'+literal+'"',output:"json",rows:"4","sort[]":"downloads desc"});
  for(const field of ["identifier","title"])params.append("fl[]",field);
  const data=await fetchJson<{response?:{docs?:{identifier:string;title:string}[]}}>("https://archive.org/advancedsearch.php?"+params,{},4500,0);
  return (data.response?.docs??[]).map(v=>({kind:"video",title:v.title,provider:"internet-archive",externalIds:{archive:v.identifier},attributes:{},
    providerUrl:"https://archive.org/details/"+encodeURIComponent(v.identifier),coverUrl:"https://archive.org/services/img/"+encodeURIComponent(v.identifier),confidence:0.65}));
}
export async function artistAlbums(query:string):Promise<EntityCandidate[]> {
  const data=await fetchJson<{data?:{id:number;title:string;cover_big?:string;link:string;artist:{name:string}}[]}>(
    "https://api.deezer.com/search/album?limit=8&q="+encodeURIComponent(query),{},4000,0);
  return (data.data??[]).filter(a=>a.artist.name.toLowerCase()===query.toLowerCase()).slice(0,4).map(a=>({
    kind:"album",title:a.title,subtitle:a.artist.name,provider:"deezer",providerUrl:a.link,coverUrl:a.cover_big,
    attributes:{artist:a.artist.name},externalIds:{deezer_album:String(a.id)},confidence:0.95
  }));
}
