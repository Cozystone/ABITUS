import {withUser,parseJson} from "@/lib/api";
import {fetchJson} from "@/lib/providers/types";
import {z} from "zod";

export function POST(req:Request){
  return withUser(async()=>{
    const {ids}=await parseJson(req,z.object({ids:z.array(z.string().regex(/^Q\d+$/)).max(40)}));
    const images:Record<string,string>={};
    if(!ids.length)return {images};
    const options={next:{revalidate:86400}} as RequestInit;
    const subjects=await fetchJson<{entities:Record<string,{sitelinks?:{enwiki?:{title:string}}}>}>(
      "https://www.wikidata.org/w/api.php?"+new URLSearchParams({action:"wbgetentities",ids:ids.join("|"),props:"sitelinks",sitefilter:"enwiki",format:"json"}),options,4000,0);
    const titles=Object.values(subjects.entities).flatMap(e=>e.sitelinks?.enwiki?.title??[]);
    if(titles.length){
      const pages=await fetchJson<{query?:{pages:{pageprops?:{wikibase_item?:string};thumbnail?:{source:string}}[]}}>(
        "https://en.wikipedia.org/w/api.php?"+new URLSearchParams({action:"query",titles:titles.join("|"),prop:"pageimages|pageprops",pithumbsize:"640",format:"json",formatversion:"2"}),options,4000,0);
      for(const page of pages.query?.pages??[]){
        const id=page.pageprops?.wikibase_item,src=page.thumbnail?.source;
        if(id && ids.includes(id) && src?.startsWith("https://upload.wikimedia.org/"))images[id]=src;
      }
    }
    return {images};
  });
}
