import {describe,it,expect} from "vitest";
import {rankCatalog} from "./catalog-rank";
import type {Tile} from "./palette";
function tile(title:string,kind:Tile["candidate"]["kind"],coverUrl?:string):Tile{
  return {id:kind+title,candidate:{title,kind,coverUrl,attributes:{},externalIds:{},provider:"test",confidence:1}};
}
describe("catalog ranking",()=>{
  it("does not depend on provider arrival order for the same batch",()=>{
    const a=[tile("Concert","video","a")],b=[tile("Street scene","image","b")];
    expect(rankCatalog({images:b,video:a},"night","night",false)).toEqual(rankCatalog({video:a,images:b},"night","night",false));
  });
  it("merges two localized profiles and preserves visible positions when new sources arrive",()=>{
    const artist=tile("Aster","artist","portrait"),song=tile("Song","music");
    const previous=rankCatalog({music:[artist,song]},"아스터","Aster",false);
    const next=rankCatalog({music:[artist,song],works:[tile("아스터","person")],images:[tile("Park","image","photo")]},"아스터","Aster",false,previous);
    expect(next.slice(0,2)).toEqual(previous);expect(next.length).toBe(3);
  });
  it("gives mood photos an opening ahead of literal titles",()=>{
    const scene=tile("Night train","image","photo"),article=tile("Solitude","text");
    expect(rankCatalog({reading:[article],context:[scene]},"Solitude","Solitude",true)[0]).toEqual(scene);
  });
});
