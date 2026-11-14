import { NextResponse } from "next/server";
import { publicProfile } from "@/lib/profile";
import { getStorage } from "@/lib/storage";

/** Serves a cover only when it belongs to an item on a public profile. Everything else in storage stays private. */
export async function GET(_req: Request, ctx: { params: Promise<{ handle: string; key: string[] }> }) {
  const { handle, key } = await ctx.params;
  const p = await publicProfile(handle);
  const wanted = key.join("/");
  if (!p || !p.items.some((e) => e.coverFileKey === wanted)) return new NextResponse("Not found", { status: 404 });
  const file = await getStorage().get(wanted);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), { headers: { "Content-Type": file.contentType, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
