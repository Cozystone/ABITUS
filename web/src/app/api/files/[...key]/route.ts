import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getStorage } from "@/lib/storage";

export async function GET(_req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthenticated", { status: 401 });
  // keys are namespaced by workspace id; only serve the caller's workspace
  if (key[0] !== user.workspaceId) return new NextResponse("Forbidden", { status: 403 });
  const file = await getStorage().get(key.join("/"));
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), {
    headers: { "Content-Type": file.contentType, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
