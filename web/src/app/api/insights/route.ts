import { desc, eq } from "drizzle-orm";
import { withUser } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { generateInsights } from "@/lib/ai/insights";
import { aiStatus } from "@/lib/ai/providers";
import { listEntities, listRelations } from "@/lib/services/workspace";

export async function GET() {
  return withUser(async (user) => {
    const db = await getDb();
    const hypotheses = await db.select().from(schema.hypotheses).where(eq(schema.hypotheses.workspaceId, user.workspaceId)).orderBy(desc(schema.hypotheses.createdAt)).limit(50);
    return { hypotheses, ai: await aiStatus() };
  });
}

/** Generate new hypotheses from the current archive. */
export async function POST() {
  return withUser(async (user) => {
    const entities = await listEntities(user.workspaceId, { limit: 400, includeFactNodes: true });
    const relations = await listRelations(user.workspaceId);
    const result = await generateInsights(entities, relations);
    const db = await getDb();
    const existing = await db.select({ statement: schema.hypotheses.statement }).from(schema.hypotheses).where(eq(schema.hypotheses.workspaceId, user.workspaceId));
    const seen = new Set(existing.map((h) => h.statement));
    const created = [];
    for (const d of result.drafts) {
      if (seen.has(d.statement)) continue;
      const [row] = await db
        .insert(schema.hypotheses)
        .values({ id: newId("hyp"), workspaceId: user.workspaceId, title: d.title, statement: d.statement, evidence: d.evidence, counterexamples: d.counterexamples, confidence: d.confidence, provider: d.provider, model: d.model })
        .returning();
      created.push(row);
    }
    return { created, provider: result.provider, model: result.model, note: result.note };
  });
}
