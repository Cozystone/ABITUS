import assert from "node:assert/strict";
import { freshOpening, type Tile } from "../src/lib/palette";
import { savedAffinity } from "../src/lib/saved-affinity";
import type { EntityCandidate } from "../src/lib/providers/types";

const rooms = [
  {name:"밤 산책", terms:["야경","앰비언트"], titles:["골목의 가로등","새벽의 잔향","막차의 창","밤의 신시사이저","강변의 불빛","정적의 악보"]},
  {name:"종이와 활자", terms:["활판","그래픽"], titles:["잉크 자국","격자 연구","인쇄소의 오후","포스터 습작","활자의 단면","그래픽 연감"]},
  {name:"바다 기록", terms:["해안","파도"], titles:["방파제 끝","밀물의 소리","겨울 해변","파도의 리듬","등대 일지","수평선 연구"]},
];
type Work = EntityCandidate & {id:string};
function work(id:string,title:string,term:string,kind:EntityCandidate["kind"]):Work {
  return {id,title,kind,tags:[term],attributes:{},externalIds:{fixture:id},provider:"simulation",confidence:1};
}
const media=["image","music","text"] as const;
const catalog:Tile[]=[];
for(let i=0;i<6;i++)for(const room of rooms){
  const candidate=work(room.name+i,room.titles[i],room.terms[i%2],media[i%3]);
  catalog.push({id:candidate.id,candidate});
}
const candidates=catalog.map(t=>t.candidate);
class Reader {
  picks:Work[]=[];
  members:(Work & {board:string})[]=[];
  hidden=new Set<string>();
  pick(w:Work){this.picks=[w,...this.picks.filter(p=>p.id!==w.id)];this.hidden.add(w.title.toLowerCase());}
  board(name:string,...works:Work[]){this.members.push(...works.map(w=>({...w,board:name})));}
}
function measure(reader:Reader,room:typeof rooms[number]){
  let hits=0;
  let example:string[]=[];
  for(let seed=1;seed<=64;seed++){
    const affinity=savedAffinity(reader.picks,candidates,reader.members,seed);
    const feed=freshOpening(catalog,reader.hidden,seed,affinity);
    assert(feed.every(t=>!reader.hidden.has(t.candidate.title.toLowerCase())));
    const first=feed.slice(0,6);
    hits+=first.filter(t=>room.titles.includes(t.candidate.title)).length;
    if(seed===1)example=first.map(t=>t.candidate.title);
  }
  return {share:hits/(64*6),example};
}
for(const room of rooms){
  const reader=new Reader();
  const cold=measure(reader,room);
  const first=work("first","첫 저장",room.terms[0],"image");
  reader.pick(first);
  const picked=measure(reader,room);
  reader.board(room.name,first,work("bridge","보드의 다른 작품",room.terms[1],"music"));
  const boarded=measure(reader,room);
  assert(picked.share>cold.share,room.name+" 픽 신호");
  assert(boarded.share>cold.share,room.name+" 보드 추천");
  reader.hidden.add(boarded.example[0].toLowerCase());
  measure(reader,room);
  const next=rooms[(rooms.indexOf(room)+1)%rooms.length];
  const before=measure(reader,next);
  for(let i=0;i<6;i++)reader.pick(work("new"+i,"새로운 픽 "+i,next.terms[i%2],"image"));
  const shifted=measure(reader,next);
  assert(shifted.share>before.share,next.name+" 취향 이동");
  const pct=(v:number)=>(100*v).toFixed(1)+"%";
  console.log(room.name+" | 상위 6개 일치율 | 첫 방문 "+pct(cold.share)+" → 픽 "+pct(picked.share)+" → 보드 "+pct(boarded.share));
  console.log("  예시 피드 · "+boarded.example.join(" / "));
  console.log("  "+next.name+"로 관심 이동 · "+pct(before.share)+" → "+pct(shifted.share));
}
