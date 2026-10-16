import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { withUser, parseJson } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { listRelations, proposeRelations } from "@/lib/services/workspace";
import { PREDICATE_BY_ID } from "@/lib/ontology/predicates";

const Create = z.object({
  fromEntityId: z.string(),
  toEntityId: z.string(),
  predicate: z.string().min(1).max(60),
  layer: z.enum(["world", "personal", "interpretation"]).optional(),
  note: z.string().max(500).optional(),
});

export async function GET(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    const ids = url.searchParams.getAll("entityId");
    return { relations: await listRelations(user.workspaceId, ids.length ? ids : undefined) };
  });
}

/** Clear rule-generated proposals that the user has not acted on (so candidates can be regenerated cleanly). */
export async function DELETE(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    if (url.searchParams.get("scope") !== "proposed") return { deleted: 0 };
    const db = await getDb();
    const res = await db
      .delete(schema.relations)
      .where(and(eq(schema.relations.workspaceId, user.workspaceId), eq(schema.relations.status, "proposed"), eq(schema.relations.provider, "rules")))
      .returning({ id: schema.relations.id });
    return { deleted: res.length };
  });
}

export async function POST(req: Request) {
  return withUser(async (user) => {
    const url = new URL(req.url);
    if (url.searchParams.get("action") === "propose") return proposeRelations(user.workspaceId);
    const body = await parseJson(req, Create);
    const def = PREDICATE_BY_ID.get(body.predicate);
    const db = await getDb();
    const [rel] = await db
      .insert(schema.relations)
      .values({
        id: newId("rel"),
        workspaceId: user.workspaceId,
        fromEntityId: body.fromEntityId,
        toEntityId: body.toEntityId,
        predicate: body.predicate,
        layer: body.layer ?? def?.layer ?? "personal",
        sourceKind: "user",
        provider: "user",
        confidence: 1,
        evidence: { note: body.note ?? null, declaredBy: "user" },
        status: "accepted",
      })
      .onConflictDoNothing()
      .returning();
    return { relation: rel ?? null };
  });
}
