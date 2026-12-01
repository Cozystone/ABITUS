import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { discover } from "@/lib/services/discover";
import { getDb, schema } from "@/lib/db/client";
import { saveCandidate } from "@/lib/capture";
import type { EntityCandidate } from "@/lib/providers";

// `mode` and `seed` are accepted from older clients and ignored: the engine decides where to look
const Body = z.object({ surface: z.enum(["home", "album"]).optional(), unseenShare: z.number().min(0).max(0.4).optional(), mode: z.string().optional(), seed: z.number().optional() });
const Act = z.object({ id: z.string(), action: z.enum(["save", "dismiss", "tried"]) });

export async function POST(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    if (url.searchParams.get("action") === "respond") {
      const { id, action } = await parseJson(req, Act);
      const db = await getDb();
      const [rec] = await db.select().from(schema.recommendations).where(and(eq(schema.recommendations.id, id), eq(schema.recommendations.workspaceId, user.workspaceId))).limit(1);
      if (!rec || rec.status !== "new") throw new ApiError(404, "Not found");
      let entityId: string | null = null;
      if (action === "save") {
        const saved = await saveCandidate(user.workspaceId, rec.candidate as unknown as EntityCandidate, { rawInput: `discover:${rec.mode}` });
        entityId = saved.entity.id;
      }
      await db.update(schema.recommendations).set({ status: action === "save" ? "saved" : action === "tried" ? "tried" : "dismissed" }).where(eq(schema.recommendations.id, id));
      return { ok: true, entityId };
    }
    const { unseenShare, surface } = await parseJson(req, Body);
    return discover(user.workspaceId, { unseenShare, limit: surface === "home" ? 24 : surface === "album" ? 5 : undefined });
  });
}
