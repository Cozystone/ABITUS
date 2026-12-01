import {describe,it,expect} from "vitest";
import {sceneMatch,lightDistance,tasteScore} from "./taste-lens";
import type {Tile} from "./palette";
const tile=(title:string,tags:string[]):Tile=>({id:title,candidate:{title,tags,kind:"image",provider:"test",externalIds:{},attributes:{},confidence:1}});
describe("fine taste",()=>{
  const reference=tile("River at dusk",["cycling","sunset"]);
  const subject=tile("Cycling home",["river"]);
  const other=tile("Studio lamp",["interior"]);
  it("separates subject affinity from color similarity",()=>{
    expect(sceneMatch(reference,subject)).toBeGreaterThan(sceneMatch(reference,other));
    const dark=Array(48).fill(20);
    expect(lightDistance(dark,Array(48).fill(25))).toBeLessThan(lightDistance(dark,Array(48).fill(205)));
    expect(lightDistance([],dark)).toBe(Infinity);
  });
  it("only rewards the selected preference",()=>{
    expect(tasteScore(subject,[{terms:["cycling"],light:null}])).toBeGreaterThan(tasteScore(other,[{terms:["cycling"],light:null}]));
    expect(tasteScore(subject,[{terms:[],light:Array(48).fill(20)}])).toBe(0);
  });
});
