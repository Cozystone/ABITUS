import {and,desc,eq,isNull,ne} from "drizzle-orm";
import {getDb,schema} from "@/lib/db/client";
import {listEntities} from "@/lib/services/workspace";

export async function recommendationContext(workspaceId:string) {
  const db=await getDb();
  const {entities:e,collections:b,collectionItems:m}=schema;
  const [picks,members]=await Promise.all([
    listEntities(workspaceId,{picksOnly:true,limit:48}),
    db.select({board:m.collectionId,id:e.id,title:e.title,tags:e.tags,attributes:e.attributes})
      .from(m).innerJoin(b,eq(m.collectionId,b.id)).innerJoin(e,eq(m.entityId,e.id))
      .where(and(eq(b.workspaceId,workspaceId),eq(e.workspaceId,workspaceId),isNull(e.deletedAt),ne(e.privacy,"excluded_from_ai")))
      .orderBy(desc(m.createdAt),m.entityId,m.collectionId).limit(512),
  ]);
  return {picks:picks.filter(p=>p.privacy!=="excluded_from_ai"),members};
}
