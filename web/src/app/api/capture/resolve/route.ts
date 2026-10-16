import { z } from "zod";
import { withUser, parseJson } from "@/lib/api";
import { resolveInput } from "@/lib/capture";
import { ENTITY_KINDS } from "@/lib/db/schema";

const Body = z.object({ input: z.string().min(1).max(5000), kind: z.enum([...ENTITY_KINDS, "any"]).optional() });

export async function POST(req: Request) {
  return withUser(async () => {
    const { input, kind } = await parseJson(req, Body);
    return resolveInput(input, kind);
  });
}
