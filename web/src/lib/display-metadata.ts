const vocabulary:Record<string,string>={
  human:"인물",composer:"작곡가","record producer":"음반 프로듀서","jazz musician":"재즈 음악가","disc jockey":"DJ","hip-hop":"힙합","hip hop":"힙합",jazz:"재즈",musician:"음악가",singer:"가수",songwriter:"싱어송라이터",artist:"아티스트","motor vehicle":"자동차",automobile:"자동차",photographer:"사진가",architect:"건축가",writer:"작가",film:"영화",album:"음반",api:"외부 자료",wikidata:"위키데이터",wikipedia:"위키백과","Japanese hip-hop producer":"일본의 힙합 프로듀서","South Korean indie rock musician":"한국의 인디 록 음악가"
};
export function metadataText(value:string|null|undefined,locale:string,localized?:unknown){
  if(!value || locale!=="ko")return value??"";
  if(typeof localized==="string" && localized.trim())return localized;
  const [,name,dates]=value.trim().match(/^(.*?)(\s*\(\d{4}[^)]*\))?$/)??[];
  const entry=Object.entries(vocabulary).find(([k])=>k.toLowerCase()===name?.toLowerCase());
  return entry?entry[1]+(dates??""):value;
}

export function youtubeVideo(ids:Record<string,string>,source?:string|null){
  if(/^[\w-]{11}$/.test(ids.youtube??""))return ids.youtube;
  try{const u=new URL(source??"");
    const host=u.hostname.toLowerCase().replace(/^(www\.|m\.)/,"");
    const id=host==="youtu.be"?u.pathname.slice(1):["youtube.com","youtube-nocookie.com"].includes(host)?u.searchParams.get("v")??u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1]:null;
    return id && /^[\w-]{11}$/.test(id)?id:null;
  }catch{return null;}
}
