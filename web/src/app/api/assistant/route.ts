import { z } from "zod";
import { withUser, parseJson } from "@/lib/api";
import { handleMessage, suggestions } from "@/lib/assistant";
import { getLocale } from "@/lib/i18n-server";

const Body = z.object({ message: z.string().min(1).max(8000) });

export async function POST(req: Request) {
  return withUser(async (user) => {
    const { message } = await parseJson(req, Body);
    return handleMessage(user.workspaceId, message, await getLocale());
  });
}

/** A few things the person could ask, made from their own archive. */
export async function GET() {
  return withUser(async (user) => ({ suggestions: await suggestions(user.workspaceId, await getLocale()) }));
}
