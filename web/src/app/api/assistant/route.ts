import { z } from "zod";
import { withUser, parseJson } from "@/lib/api";
import { handleMessage, suggestions } from "@/lib/assistant";
import { getLocale } from "@/lib/i18n-server";

// `onScreen`: titles from the previous answer, so "put that on the board" has something to point at
const Body = z.object({ message: z.string().min(1).max(8000), onScreen: z.array(z.string().max(200)).max(12).optional() });

export async function POST(req: Request) {
  return withUser(async (user) => {
    const { message, onScreen } = await parseJson(req, Body);
    return handleMessage(user.workspaceId, message, await getLocale(), onScreen ?? []);
  });
}

/** A few things the person could ask, made from their own archive. */
export async function GET() {
  return withUser(async (user) => ({ suggestions: await suggestions(user.workspaceId, await getLocale()) }));
}
