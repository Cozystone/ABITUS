import { z } from "zod";
import { withUser, parseJson } from "@/lib/api";
import { buildDaily, recordDailyFeedback } from "@/lib/services/daily";
import { getLocale } from "@/lib/i18n-server";

export async function GET() {
  return withUser(async (user) => buildDaily(user.workspaceId, await getLocale()));
}

const Body = z.object({
  date: z.string().optional(),
  slot: z.enum(["new", "old", "common", "try"]),
  entityId: z.string().nullable().optional(),
  recommendationId: z.string().nullable().optional(),
  action: z.enum(["seen", "like", "skip", "tried"]),
});

export async function POST(req: Request) {
  return withUser(async (user) => {
    const body = await parseJson(req, Body);
    await recordDailyFeedback(user.workspaceId, body);
    return { ok: true };
  });
}
