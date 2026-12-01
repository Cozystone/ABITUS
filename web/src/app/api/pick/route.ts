import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, parseJson, ApiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db/client";
import { ENTITY_KINDS } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { saveCandidate } from "@/lib/capture";

const input = z.object({ action:z.enum(["save","dismiss"]).default("save"), candidate: z.object({
  kind:z.enum(ENTITY_KINDS), title:z.string().min(1).max(500), subtitle:z.string().optional(), description:z.string().optional(), year:z.number().int().optional(),
  coverUrl:z.string().refine(v => /^https?:\/\//.test(v) || /^\/samples\/[\w-]+\.webp$/.test(v)).optional(), provider:z.string().min(1).max(80), providerUrl:z.string().url().optional(),
  externalIds:z.record(z.string(), z.string()), tags:z.array(z.string()).optional(), attributes:z.record(z.string(),z.unknown()), confidence:z.number().min(0).max(1),
  worldFacts:z.array(z.object({predicate:z.string(),objectTitle:z.string(),objectKind:z.enum(ENTITY_KINDS),objectExternalIds:z.record(z.string(),z.string()).optional()})).optional()
}) });
export async function PATCH(req:Request) {
  return withUser(async user=>{
    const {id}=await parseJson(req,z.object({id:z.string().min(1)}));
    const db=await getDb(), t=schema.entities;
    const [row]=await db.update(t).set({attributes:sql`jsonb_set(${t.attributes}, '{picked}', 'true'::jsonb)`,updatedAt:new Date()})
      .where(and(eq(t.workspaceId,user.workspaceId),eq(t.id,id),isNull(t.deletedAt))).returning({id:t.id});
    if(!row)throw new ApiError(404,"Not found");
    return row;
  });
}
export async function POST(req:Request) {
  return withUser(async user => {
    const { candidate:c, action } = await parseJson(req,input);
    const db = await getDb();
    if (action === "dismiss") {
      await db.insert(schema.recommendations).values({id:newId("rec"),workspaceId:user.workspaceId,mode:"adjacent",status:"dismissed",candidate:c,provider:c.provider,reason:"Explicit dismissal"});
      return {ok:true};
    }
    const t = schema.entities;
    const ids = Object.entries(c.externalIds).filter(([,v]) => v);
    const exact = ids.map(([k,v]) => sql`${t.externalIds}->>${k} = ${v}`);
    const identity = exact.length ? sql.join(exact,sql` or `) : and(eq(t.kind,c.kind),eq(t.title,c.title));
    const [existing] = await db.update(t).set({ updatedAt:new Date(), attributes:sql`jsonb_set(${t.attributes}, '{picked}', 'true'::jsonb)` })
      .where(and(eq(t.workspaceId,user.workspaceId),isNull(t.deletedAt),sql`(${identity})`)).returning({id:t.id});
    if (existing) return { id:existing.id };
    const {entity} = await saveCandidate(user.workspaceId,{ ...c, attributes:{...c.attributes,picked:true} });
    return {id:entity.id};
  });
}
