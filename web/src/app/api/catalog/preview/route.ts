import { withUser, ApiError } from "@/lib/api";
import { fetchJson } from "@/lib/providers/types";

export async function GET(request:Request) {
  return withUser(async()=>{
    const id=new URL(request.url).searchParams.get("track")??"";
    if(!/^\d{1,16}$/.test(id))throw new ApiError(400,"Invalid track");
    const track=await fetchJson<{preview?:string}>("https://api.deezer.com/track/"+id,{cache:"no-store"},3500,0);
    return {url:track.preview?.startsWith("https://")?track.preview:null};
  });
}
