import { eq } from "drizzle-orm";
import { withUser } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { ensureDefaultCanvas } from "@/lib/services/workspace";

/** List the workspace's boards; the default board is created on first call. */
export async function GET() {
  return withUser(async (user) => {
    const def = await ensureDefaultCanvas(user.workspaceId);
    const db = await getDb();
    const canvases = await db.select().from(schema.canvasDocuments).where(eq(schema.canvasDocuments.workspaceId, user.workspaceId));
    return { defaultId: def.id, canvases };
  });
}
