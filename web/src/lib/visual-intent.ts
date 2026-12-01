type Family = {aliases:string[]; facets:[string,string][]};
const families:Family[]=[
  {aliases:["낭만","낭만적인","낭만적인 분위기","romantic mood"],facets:[["강변의 노을","river sunset cyclists"],["겨울밤","snowy street at night"],["꽃을 건네는 순간","couple bouquet flowers"],["여름 기차 여행","summer train window"]]},
  {aliases:["gentleman","gentlemen","젠틀맨","신사","menswear","남성복","dandy"],facets:[["테일러링","double breasted suit"],["스트리트 스타일","Pitti Uomo"],["아틀리에","Savile Row tailoring"],["클럽 인테리어","gentlemen's club interior"]]},
  {aliases:["brutalism","브루탈리즘","콘크리트 건축"],facets:[["콘크리트","brutalist concrete facade"],["집합 주택","Habitat 67"],["문화 공간","Barbican Centre interior"]]},
  {aliases:["jazz","재즈","jazz club"],facets:[["클럽","jazz club interior"],["라이브","jazz quartet concert"],["음반","jazz album cover"]]},
  {aliases:["noir","누아르","film noir"],facets:[["빛과 그림자","film noir still"],["야경","night street photography"],["필름","film noir cinematography"]]},
  {aliases:["japanese garden","일본 정원","zen garden"],facets:[["돌과 모래","ryoanji rock garden"],["이끼","Saihoji moss garden"],["찻집","Japanese tea house garden"]]},
];
export function visualIntent(query:string){
  const key=query.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
  for(const family of families){
    if(family.aliases.includes(key))return family.facets;
    const exact=family.facets.find(([,term])=>term.toLowerCase()===key);
    if(exact)return [exact];
  }
  return [];
}
