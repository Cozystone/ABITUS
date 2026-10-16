import { NextResponse } from "next/server";
import { enrichPendingAll } from "@/lib/enrich";

/**
 * Cron: identify pending items across all workspaces. Protected by CRON_SECRET (Vercel sends it as a Bearer token).
 * Also callable by the owner locally without the secret when CRON_SECRET is unset (development).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (secret && auth !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limit = Math.min(50, Number(new URL(req.url).searchParams.get("limit") ?? 20) || 20);
  const r = await enrichPendingAll(limit);
  return NextResponse.json({ processed: r.processed, done: r.results.filter((x) => x.status === "done").length, unmatched: r.results.filter((x) => x.status === "unmatched").length, failed: r.results.filter((x) => x.status === "failed").length });
}
