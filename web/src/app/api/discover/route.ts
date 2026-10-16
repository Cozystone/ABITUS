import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { discover } from "@/lib/services/discover";
import { getDb, schema } from "@/lib/db/client";
import { saveCandidate } from "@/lib/capture";
import type { EntityCandidate } from "@/lib/providers";

const Body = z.object({ mode: z.enum(["adjacent", "cross_domain", "serendipity"]), seed: z.number().optional() });
const Act = z.object({ id: z.string(), action: z.enum(["save", "dismiss", "tried"]) });

export async function POST(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    if (url.searchParams.get("action") === "respond") {
      const { id, action } = await parseJson(req, Act);
      const db = await getDb();
      const [rec] = await db.select().from(schema.recommendations).where(and(eq(schema.recommendations.id, id), eq(schema.recommendations.workspaceId, user.workspaceId))).limit(1);
      if (!rec) throw new ApiError(404, "Not found");
      let entityId: string | null = null;
      if (action === "save") {
        const saved = await saveCandidate(user.workspaceId, rec.candidate as unknown as EntityCandidate, { rawInput: `discover:${rec.mode}` });
        entityId = saved.entity.id;
      }
      await db.update(schema.recommendations).set({ status: action === "save" ? "saved" : action === "tried" ? "tried" : "dismissed" }).where(eq(schema.recommendations.id, id));
      return { ok: true, entityId };
    }
    const { mode, seed } = await parseJson(req, Body);
    return discover(user.workspaceId, mode, seed);
  });
}
