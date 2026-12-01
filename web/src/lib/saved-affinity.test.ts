import {test,expect} from "vitest";
import {savedAffinity} from "./saved-affinity";
test("a saved subject favors related works across media and discounts universal tags",()=>{
  const work=(title:string,tags:string[])=>({title,tags,attributes:{}});
  const pool=[work("record",["jazz","culture"]),work("poster",["design","culture"])];
  const score=savedAffinity([work("concert",["Jazz","culture"])],pool);
  expect(score(pool[0])).toBeGreaterThan(score(pool[1]));
  expect(score(pool[1])).toBe(0);
  expect(savedAffinity([],pool)(pool[0])).toBe(0);
});

test("board neighbors bridge disjoint subjects without promoting disconnected candidates",()=>{
  const start={id:"a",title:"portrait",tags:[],attributes:{}};
  const neighbor={id:"b",title:"album",tags:["ambient"],attributes:{}};
  const pool=[{...neighbor,title:"film score"},{...neighbor,title:"poster",tags:["graphics"]}];
  const edges=[{...start,board:"evening"},{...neighbor,board:"evening"}];
  const score=savedAffinity([start],pool,edges,3);
  expect(score(pool[0])).toBeGreaterThan(score(pool[1]));
  expect(savedAffinity([start],pool,[],3)(pool[0])).toBe(0);
});
