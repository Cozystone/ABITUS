import type {Tile} from "./palette";
export type Lens="scene"|"light";
const words=(text:string)=>text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)??[];
export function sceneWords({candidate:c}:Tile){
  return new Set(words([...(c.tags??[]),c.attributes.facet,c.attributes.artist,c.attributes.author,c.title].filter(Boolean).join(" ")).filter(w=>!["the","and","with","from","file","photo","image","photography"].includes(w)));
}
export function sceneMatch(a:Tile,b:Tile){
  const x=sceneWords(a),y=sceneWords(b);
  return [...x].filter(v=>y.has(v)).length/Math.sqrt(Math.max(1,x.size*y.size));
}
// Coarse spatial color and luminance, measured on a 4×4 thumbnail.
export function lightDistance(a:number[],b:number[]){
  if(a.length!==48 || b.length!==48)return Infinity;
  return a.reduce((sum,value,i)=>sum+Math.abs(value-b[i]),0)/(48*255);
}
const cache=new Map<string,Promise<number[]|null>>();
export function readLight(url:string|undefined):Promise<number[]|null>{
  if(!url)return Promise.resolve(null);
  const prior=cache.get(url);if(prior)return prior;
  const task=new Promise<number[]|null>(resolve=>{
    const image=new Image();image.crossOrigin="anonymous";image.referrerPolicy="no-referrer";
    const timer=setTimeout(()=>{image.onload=null;image.onerror=null;resolve(null);},2300);
    image.onload=()=>{clearTimeout(timer);try{
      const canvas=document.createElement("canvas");canvas.width=4;canvas.height=4;
      const ctx=canvas.getContext("2d");if(!ctx)return resolve(null);
      ctx.drawImage(image,0,0,4,4);const bytes=ctx.getImageData(0,0,4,4).data;
      resolve(Array.from(bytes).filter((_,i)=>i%4!==3));
    }catch{resolve(null);}};
    image.onerror=()=>{clearTimeout(timer);resolve(null);};image.src=url;
  });
  if(cache.size>=160)cache.delete(cache.keys().next().value!);
  cache.set(url,task);return task;
}
export type Preference={terms:string[];light:number[]|null};
export function preferences(workspace:string):Preference[]{
  try{return (JSON.parse(localStorage.getItem("abitus.lenses."+workspace)||"[]") as Preference[]).filter(p=>Array.isArray(p.terms)&&p.terms.every(t=>typeof t==="string")&&(p.light===null || Array.isArray(p.light)&&p.light.length===48&&p.light.every(Number.isFinite))).slice(0,12);}catch{return [];}
}
export function remember(workspace:string,p:Preference){
  try{localStorage.setItem("abitus.lenses."+workspace,JSON.stringify([p,...preferences(workspace).filter(old=>JSON.stringify(old)!==JSON.stringify(p))].slice(0,12)));}catch{}
}
export function tasteScore(tile:Tile,prefs:Preference[]){
  const words=sceneWords(tile);
  return Math.min(1,prefs.reduce((sum,p,i)=>sum+p.terms.filter(t=>words.has(t)).length/(1+i),0));
}
