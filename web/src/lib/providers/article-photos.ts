import { fetchJson,type EntityCandidate } from "./types";

// Photos used by the subject's own encyclopedia article, with their original file pages.
export async function articlePhotos(query:string):Promise<EntityCandidate[]> {
  const lang=/[가-힣]/.test(query)?"ko":"en";
  const params=new URLSearchParams({action:"query",generator:"images",titles:query,redirects:"1",gimlimit:"24",prop:"imageinfo",iiprop:"url|size|mime",iiurlwidth:"500",format:"json"});
  const result=await fetchJson<{query?:{pages?:Record<string,{title:string;imageinfo?:{thumburl:string;descriptionurl:string;width:number;height:number;mime:string}[]}>}}>("https://"+lang+".wikipedia.org/w/api.php?"+params,{},4200,0);
  const names=query.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(w=>w.length>2)??[];
  return Object.values(result.query?.pages??{}).flatMap(page=>{
    const i=page.imageinfo?.[0];
    if(!i?.thumburl || i.width<350 || !/^image\/(jpeg|webp|png)$/.test(i.mime) || /logo|flag of|icon|symbol|wordmark|wikidata/i.test(page.title))return [];
    const name=page.title.replace(/^[^:]+:/,"").replace(/\.[^.]+$/,"").replaceAll("_"," ");
    if(!names.some(word=>name.toLowerCase().includes(word)))return [];
    return [{kind:"image" as const,title:name,subtitle:query,provider:"wikipedia-photo",providerUrl:i.descriptionurl,coverUrl:i.thumburl,externalIds:{wiki_file:page.title},tags:[query],attributes:{width:i.width,height:i.height,source:i.descriptionurl},confidence:0.8}];
  });
}
export async function linkedPosts(query:string):Promise<EntityCandidate[]> {
  const lang=/[가-힣]/.test(query)?"ko":"en";
  const params=new URLSearchParams({action:"query",prop:"extlinks",titles:query,redirects:"1",ellimit:"100",formatversion:"2",format:"json"});
  const data=await fetchJson<{query?:{pages?:{extlinks?:{url:string}[]}[]}}>("https://"+lang+".wikipedia.org/w/api.php?"+params,{},3500,0);
  return (data.query?.pages?.[0]?.extlinks??[]).flatMap(({url})=>{
    const match=/^https:\/\/(?:www\.)?instagram\.com\/(p|reel)\/([\w-]+)\/?(?:[?#].*)?$/i.exec(url);
    if(!match)return [];
    const permalink="https://www.instagram.com/"+match[1]+"/"+match[2]+"/";
    return [{kind:"url" as const,title:query+" · Instagram "+match[2],provider:"instagram",providerUrl:permalink,externalIds:{url:permalink},attributes:{source:permalink},confidence:0.75}];
  });
}
