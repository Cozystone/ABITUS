import {describe,expect,it} from "vitest";
import {metadataText,youtubeVideo} from "./display-metadata";
describe("item display",()=>{
  it("localizes general descriptions while preserving names and dates",()=>{
    expect(metadataText("Japanese hip-hop producer (1974–2010)","ko")).toBe("일본의 힙합 프로듀서 (1974–2010)");
    expect(metadataText("Honda Inspire","ko")).toBe("Honda Inspire");
    expect(metadataText("composer","en")).toBe("composer");
  });
  it("recognizes saved and recommended YouTube links",()=>{
    for(const link of ["https://youtu.be/abcdefghijk","https://youtube.com/shorts/abcdefghijk","https://www.youtube.com/watch?v=abcdefghijk"])expect(youtubeVideo({},link)).toBe("abcdefghijk");
    expect(youtubeVideo({},"https://example.org/watch?v=abcdefghijk")).toBeNull();
  });
});
