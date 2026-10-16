import { NextResponse } from "next/server";
import { aiStatus } from "@/lib/ai/providers";
import { dbDriverName, getDb } from "@/lib/db/client";
import { tmdbEnabled } from "@/lib/providers";

export async function GET() {
  const t0 = Date.now();
  await getDb();
  return NextResponse.json({
    ok: true,
    db: { driver: dbDriverName(), readyMs: Date.now() - t0, databaseUrlSet: !!process.env.DATABASE_URL, storage: process.env.STORAGE_DRIVER ?? (process.env.BLOB_READ_WRITE_TOKEN ? "blob(auto)" : "fs(auto)") },
    ai: await aiStatus(),
    providers: { opengraph: true, musicbrainz: true, wikidata: true, tmdb: tmdbEnabled() },
    version: "0.1.0",
  });
}
