/**
 * Daily ABITUS (M4): a finite set of up to four slots built from the user's own archive — new today, something loved
 * a while ago, a common thread found recently, something to try this week. Deterministic for the day (seeded), skips
 * what the user already saw or skipped (taste_signal rows), never invents patterns when data is thin.
 */
import "server-only";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { newId } from "@/lib/ids";
import { predicateLabel, humanizeEvidence } from "@/lib/ontology/predicates";
import type { Entity } from "@/lib/db/schema";

export type DailySlot = "new" | "old" | "common" | "try";
export interface DailyItem {
  slot: DailySlot;
  entity: Pick<Entity, "id" | "kind" | "title" | "subtitle" | "year" | "coverUrl" | "attributes" | "tags" | "createdAt" | "description"> | null;
  /** second entity for a "common" thread */
  other?: Pick<Entity, "id" | "title" | "coverUrl" | "kind"> | null;
  title: string;
  reason: string;
  href: string;
  relationId?: string;
  recommendationId?: string;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export async function buildDaily(workspaceId: string, locale: "ko" | "en" = "ko", now = new Date()): Promise<{ date: string; items: DailyItem[] }> {
  const db = await getDb();
  const date = dayKey(now);
  const seed = hash(`${workspaceId}|${date}`);
  const ko = locale === "ko";
  const entities = await db
    .select()
    .from(schema.entities)
    .where(eq(schema.entities.workspaceId, workspaceId))
    .orderBy(desc(schema.entities.createdAt))
    .limit(600);
  const real = entities.filter((e) => !(e.attributes as { isFactNode?: boolean }).isFactNode && !e.deletedAt);
  if (real.length < 3) return { date, items: [] };

  // what the user saw / skipped / tried through this feature in the last 30 days
  const since = new Date(now.getTime() - 30 * 864e5);
  const signals = await db
    .select({ entityId: schema.tasteSignals.entityId, kind: schema.tasteSignals.kind })
    .from(schema.tasteSignals)
    .where(and(eq(schema.tasteSignals.workspaceId, workspaceId), gte(schema.tasteSignals.createdAt, since), inArray(schema.tasteSignals.kind, ["viewed", "disliked", "experienced", "revisited"])));
  const seen = new Set(signals.map((s) => s.entityId).filter(Boolean) as string[]);
  const byId = new Map(real.map((e) => [e.id, e]));
  const pick = <T,>(arr: T[], salt: number): T | null => (arr.length ? arr[(seed + salt) % arr.length] : null);
  const items: DailyItem[] = [];

  // 1) new today: a relation created in the last 7 days (not world facts) whose entities exist
  const weekAgo = new Date(now.getTime() - 7 * 864e5);
  const recentRels = await db
    .select()
    .from(schema.relations)
    .where(and(eq(schema.relations.workspaceId, workspaceId), gte(schema.relations.createdAt, weekAgo)))
    .orderBy(desc(schema.relations.createdAt))
    .limit(200);
  const fresh = recentRels.filter((r) => r.layer !== "world" && r.status !== "rejected" && byId.has(r.fromEntityId) && byId.has(r.toEntityId) && !seen.has(r.fromEntityId));
  const nr = pick(fresh, 1);
  if (nr) {
    const a = byId.get(nr.fromEntityId)!;
    const b = byId.get(nr.toEntityId)!;
    items.push({
      slot: "new",
      entity: a,
      other: b,
      title: `${a.title} ↔ ${b.title}`,
      reason: ko ? `${predicateLabel(nr.predicate, "ko")}, ${nr.sourceKind === "ai" ? "AI의 해석" : nr.sourceKind === "rules" ? "규칙으로 찾은 연결" : nr.sourceKind === "user" ? "내가 만든 연결" : "카탈로그의 사실"}` : `${predicateLabel(nr.predicate)}, ${nr.sourceKind === "ai" ? "an AI interpretation" : nr.sourceKind === "rules" ? "found by rules" : nr.sourceKind === "user" ? "your own link" : "a catalogue fact"}`,
      href: `/w/world?view=constellation&focus=${a.id}`,
      relationId: nr.id,
    });
  }

  // 2) something loved a while ago: older than 21 days, not seen lately, prefer items with covers
  const old = real.filter((e) => now.getTime() - +new Date(e.createdAt) > 21 * 864e5 && !seen.has(e.id) && e.id !== nr?.fromEntityId);
  const oldPool = old.filter((e) => e.coverUrl).length >= 3 ? old.filter((e) => e.coverUrl) : old;
  const o = pick(oldPool, 2);
  if (o) {
    const days = Math.round((now.getTime() - +new Date(o.createdAt)) / 864e5);
    items.push({ slot: "old", entity: o, title: o.title, reason: ko ? `${days}일 전에 담았어요` : `kept ${days} days ago`, href: `/w/entity/${o.id}` });
  }

  // 3) a common thread: an accepted or proposed shared_attribute / shared_maker relation with evidence detail
  const threads = (
    await db
      .select()
      .from(schema.relations)
      .where(and(eq(schema.relations.workspaceId, workspaceId), inArray(schema.relations.predicate, ["shared_attribute", "shared_maker", "semantically_similar"])))
      .orderBy(desc(schema.relations.createdAt))
      .limit(300)
  ).filter((r) => r.status !== "rejected" && byId.has(r.fromEntityId) && byId.has(r.toEntityId) && r.id !== nr?.id && !seen.has(r.fromEntityId));
  const th = pick(threads, 3);
  if (th) {
    const a = byId.get(th.fromEntityId)!;
    const b = byId.get(th.toEntityId)!;
    const detail = humanizeEvidence((th.evidence as { detail?: string } | null)?.detail, locale) || predicateLabel(th.predicate, locale);
    items.push({ slot: "common", entity: a, other: b, title: `${a.title}, ${b.title}`, reason: detail, href: `/w/world?view=constellation&focus=${a.id}`, relationId: th.id });
  }

  // 4) something to try: a new recommendation, else a place/food/experience-like item never marked experienced
  const [reco] = await db
    .select()
    .from(schema.recommendations)
    .where(and(eq(schema.recommendations.workspaceId, workspaceId), eq(schema.recommendations.status, "new")))
    .orderBy(desc(schema.recommendations.createdAt))
    .limit(1);
  if (reco) {
    const c = reco.candidate as { title?: string; kind?: string; coverUrl?: string };
    items.push({ slot: "try", entity: null, title: c.title ?? "—", reason: reco.reason, href: "/w/discover", recommendationId: reco.id });
  } else {
    const experienced = new Set(signals.filter((s) => s.kind === "experienced").map((s) => s.entityId));
    const tryPool = real.filter((e) => ["place", "food", "music", "film", "album"].includes(e.kind) && !experienced.has(e.id) && !seen.has(e.id) && e.id !== o?.id);
    const tr = pick(tryPool, 4);
    if (tr) items.push({ slot: "try", entity: tr, title: tr.title, reason: ko ? (tr.kind === "place" ? "이번 주에 가보기" : tr.kind === "food" ? "이번 주에 먹어보기" : tr.kind === "film" ? "이번 주에 보기" : "이번 주에 듣기") : tr.kind === "place" ? "go this week" : tr.kind === "food" ? "eat this week" : tr.kind === "film" ? "watch this week" : "listen this week", href: `/w/entity/${tr.id}` });
  }
  return { date, items };
}

/** Feedback on a daily slot → taste signals (seen / like / skip / tried). Never AI inference; a user statement. */
export async function recordDailyFeedback(workspaceId: string, input: { entityId?: string | null; action: "seen" | "like" | "skip" | "tried"; recommendationId?: string | null }): Promise<void> {
  const db = await getDb();
  const kind = input.action === "like" ? "liked" : input.action === "skip" ? "disliked" : input.action === "tried" ? "experienced" : "viewed";
  if (input.entityId) await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId, entityId: input.entityId, kind, weight: input.action === "skip" ? 0.5 : 1 });
  if (input.recommendationId && (input.action === "tried" || input.action === "skip"))
    await db
      .update(schema.recommendations)
      .set({ status: input.action === "tried" ? "tried" : "dismissed" })
      .where(and(eq(schema.recommendations.id, input.recommendationId), eq(schema.recommendations.workspaceId, workspaceId)));
}
