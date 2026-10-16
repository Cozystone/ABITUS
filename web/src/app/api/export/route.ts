import { eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, schema } from "@/lib/db/client";

/** Whole-archive export (privacy principle: the user's data is theirs). Vectors are omitted; everything else is included. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  const db = await getDb();
  const ws = user.workspaceId;
  const entities = (await db.select().from(schema.entities).where(eq(schema.entities.workspaceId, ws))).map((row) => {
    const copy: Record<string, unknown> = { ...row };
    delete copy.embedding;
    return copy;
  });
  const canvases = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, ws));
  const canvasIds = canvases.map((c) => c.id);
  const data = {
    exportedAt: new Date().toISOString(),
    user: { email: user.email, displayName: user.displayName },
    sources: await db.select().from(schema.sources).where(eq(schema.sources.workspaceId, ws)),
    entities,
    relations: await db.select().from(schema.relations).where(eq(schema.relations.workspaceId, ws)),
    canvases,
    canvasObjects: canvasIds.length ? await db.select().from(schema.canvasObjects).where(inArray(schema.canvasObjects.canvasId, canvasIds)) : [],
    hypotheses: await db.select().from(schema.hypotheses).where(eq(schema.hypotheses.workspaceId, ws)),
    experiences: await db.select().from(schema.experiences).where(eq(schema.experiences.workspaceId, ws)),
    recommendations: await db.select().from(schema.recommendations).where(eq(schema.recommendations.workspaceId, ws)),
    signals: await db.select().from(schema.tasteSignals).where(eq(schema.tasteSignals.workspaceId, ws)),
  };
  return new NextResponse(JSON.stringify(data, null, 1), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="motive-export-${new Date().toISOString().slice(0, 10)}.json"` },
  });
}
