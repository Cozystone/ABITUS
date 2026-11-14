import { z } from "zod";
import { withUser, parseJson } from "@/lib/api";
import { buildDaily, recordDailyFeedback } from "@/lib/services/daily";

export async function GET() {
  return withUser(async (user) => buildDaily(user.workspaceId));
}

const Body = z.object({
  date: z.string().optional(),
  slot: z.string().max(8).optional(),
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
