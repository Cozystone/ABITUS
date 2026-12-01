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
