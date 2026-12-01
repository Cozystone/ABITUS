import type {EntityCandidate} from "./providers/types";
type Work=Pick<EntityCandidate,"title"|"attributes"|"tags"> & {id?:string};
type Member=Work & {id:string; board:string};

function subjects(work:Work) {
  const values=[...(work.tags??[]),work.attributes.author,work.attributes.artist,
    ...(Array.isArray(work.attributes.genres)?work.attributes.genres:[]),
    ...(Array.isArray(work.attributes.directors)?work.attributes.directors:[])];
  return new Set(values.filter((v):v is string=>typeof v==="string")
    .map(v=>v.normalize("NFKC").trim().toLowerCase()).filter(v=>v.length>1));
}

// A workspace-local bipartite graph. Boards carry co-save evidence; subjects
// connect previously unseen catalog works to that graph.
export function savedAffinity(saved:Work[],pool:Work[],members:Member[]=[],seed=1) {
  const scores=new Map<Work,number>();
  if(!saved.length || !pool.length)return ()=>0;
  let state=seed>>>0;
  function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
  const nodes=new Map<string,Work>();
  const starts=saved.map((w,i)=>{const id="saved:"+(w.id??i);nodes.set(id,w);return id;});
  const edges=new Map<string,Set<string>>();
  function connect(a:string,b:string){
    for(const [from,to] of [[a,b],[b,a]]){
      if(!edges.has(from))edges.set(from,new Set());
      edges.get(from)!.add(to);
    }
  }
  for(const m of members){
    const id="saved:"+m.id;
    nodes.set(id,m);connect(id,"board:"+m.board);
  }
  const candidates=new Map<string,Work>();
  const frequency=new Map<string,number>();
  pool.forEach((work,i)=>{
    const id="candidate:"+i;
    nodes.set(id,work);candidates.set(id,work);
    for(const term of subjects(work))frequency.set(term,(frequency.get(term)??0)+1);
  });
  for(const [id,work] of nodes)for(const term of subjects(work)){
    if(pool.length>1 && frequency.get(term)===pool.length)continue;
    connect(id,"subject:"+term);
  }
  const neighbors=new Map([...edges].map(([id,list])=>[id,[...list]]));
  const sample=(id:string)=>{const list=neighbors.get(id);return list?.[Math.floor(random()*list.length)];};
  starts.forEach((start,index)=>{
    let current=start, frequent=0;
    const visits=new Map<string,number>();
    const budget=Math.min(384,Math.ceil(128*Math.sqrt(neighbors.get(start)?.length??0)/Math.sqrt(1+index/8)));
    for(let step=0;step<budget && frequent<6;step++){
      const bridge=sample(current);
      const next=bridge && sample(bridge);
      if(!next)break;
      if(candidates.has(next)){
        const n=(visits.get(next)??0)+1;
        visits.set(next,n);
        if(n===6)frequent++;
      }
      current=random()<0.3?start:next;
    }
    for(const [id,count] of visits){
      const work=candidates.get(id)!;
      scores.set(work,(scores.get(work)??0)+Math.sqrt(count));
    }
  });
  const max=Math.max(1,...scores.values());
  return (work:Work)=>1.5*((scores.get(work)??0)/max)**2;
}
