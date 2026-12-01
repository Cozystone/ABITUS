import { fetchJson,type EntityCandidate } from "./types";
interface Photo {id:string; title:string; thumbnail:string; foreign_landing_url:string;creator:string;license:string;license_version:string;license_url:string;width:number;height:number;tags?:{name:string}[]}
export async function openversePhotos(query:string,limit=6,page=1):Promise<EntityCandidate[]>{
  const params=new URLSearchParams({q:query,page_size:String(limit),page:String(page),mature:"false",license:"cc0,by,by-sa",extension:"jpg"});
  const data=await fetchJson<{results:Photo[]}>("https://api.openverse.org/v1/images/?"+params,{next:{revalidate:3600}} as RequestInit,6500,0);
  return (data.results??[]).filter(p=>p.title && p.thumbnail && p.foreign_landing_url && (p.width||800)>=480).map(p=>({
    kind:"image",title:p.title,subtitle:p.creator,provider:"openverse",providerUrl:p.foreign_landing_url,coverUrl:p.thumbnail,
    externalIds:{openverse:p.id},tags:(p.tags??[]).slice(0,12).map(t=>t.name),confidence:0.65,
    attributes:{width:p.width,height:p.height,licenseUrl:p.license_url,credit:[p.creator,"CC "+p.license.toUpperCase()+" "+p.license_version].filter(Boolean).join(" · ")}
  }));
}
