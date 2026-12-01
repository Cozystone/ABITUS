type Subject = {title:string; tags?:string[]; attributes:Record<string,unknown>};

// One hop from a saved work to its subjects, one more to a candidate.
function subjects(work:Subject) {
  const values = [...(work.tags ?? []), work.attributes.author, work.attributes.artist,
    ...(Array.isArray(work.attributes.genres) ? work.attributes.genres : []),
    ...(Array.isArray(work.attributes.directors) ? work.attributes.directors : [])];
  return new Set(values.filter((v):v is string=>typeof v==="string")
    .map(v=>v.normalize("NFKC").trim().toLowerCase()).filter(v=>v.length>1));
}

export function savedAffinity(saved:Subject[], pool:Subject[]) {
  const weights=new Map<string,number>(), frequency=new Map<string,number>();
  saved.forEach((work,index)=>{
    const keys=subjects(work);
    for(const key of keys)weights.set(key,(weights.get(key)??0)+1/Math.sqrt((1+index/8)*keys.size));
  });
  for(const work of pool)for(const key of subjects(work))frequency.set(key,1+(frequency.get(key)??0));
  return (work:Subject)=>{
    const keys=subjects(work);
    let score=0;
    for(const key of keys)score+=(weights.get(key)??0)*Math.log((pool.length+1)/(1+(frequency.get(key)??0)));
    return Math.min(1.5,Math.log1p(score/Math.sqrt(Math.max(1,keys.size))));
  };
}
