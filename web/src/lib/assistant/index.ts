/**
 * The assistant: the person's own secretary for their world. It answers questions from their archive (what am I
 * drawn to lately, what touches this, what have I not looked at), files what it is handed (links, lines, names,
 * lists) and brings up what the new things touch. Routing and retrieval are deterministic; the language model
 * (lib/assistant/model.ts) is optional and replaceable.
 */
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import type { Entity } from "@/lib/db/schema";
import { KIND_WORDS } from "@/lib/services/home";
import type { EntityCandidate } from "@/lib/providers/types";
import { saveCandidate } from "@/lib/capture";
import { search } from "@/lib/search";
import { loadWorld, type World } from "@/lib/engine";
import { recall } from "@/lib/engine/resonance";
import { stateSeeds } from "@/lib/engine/today";
import { answer as speak, extractNamed } from "./model";
import { planMessage, type AskTopic, type PlannedItem } from "./plan";

export interface AssistantReply {
  intent: "save" | "ask";
  saved: Entity[];
  already: Entity[];
  related: Entity[];
  answer: Entity[];
  question?: string;
  topic?: AskTopic;
  /** a spoken answer, only when the assistant has a model of its own; says which model wrote it */
  text?: string;
  model?: string;
}

function toCandidate(item: PlannedItem): EntityCandidate {
  switch (item.type) {
    case "url":
      return { kind: "url", title: item.url, externalIds: { url: item.url }, attributes: { url: item.url, enrichment: "pending" }, provider: "manual", providerUrl: item.url, confidence: 0.5 };
    case "quote":
      return { kind: "text", title: item.text.length > 80 ? item.text.slice(0, 77) + "…" : item.text, subtitle: item.author, attributes: { text: item.text, author: item.author ?? null, isQuote: true }, externalIds: {}, provider: "manual", confidence: 1 };
    case "note":
      return { kind: "note", title: item.text.split("\n")[0].slice(0, 80), description: item.text, attributes: { text: item.text }, externalIds: {}, provider: "manual", confidence: 1 };
    case "lookup":
      return { kind: item.hint === "any" ? "object" : item.hint, title: item.query.slice(0, 200), externalIds: {}, attributes: { rawInput: item.query, enrichment: "pending" }, provider: "manual", confidence: 0.3 };
  }
}

async function existing(workspaceId: string, c: EntityCandidate): Promise<Entity | null> {
  const db = await getDb();
  const url = c.externalIds.url;
  const rows = url
    ? await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, workspaceId), sql`${schema.entities.externalIds} @> ${JSON.stringify({ url })}::jsonb`)).limit(1)
    : await db.select().from(schema.entities).where(and(eq(schema.entities.workspaceId, workspaceId), sql`lower(${schema.entities.title}) = ${c.title.toLowerCase()}`)).limit(1);
  return rows[0] ?? null;
}

const DAY = 864e5;

/** What the person kept and said lately, then what that brings to mind in their own graph. */
function lately(world: World, now: Date): Entity[] {
  const seeds = stateSeeds(world.things, world.signals, world.portrait, now);
  const byId = new Map(world.things.map((t) => [t.id, t.entity]));
  const recent = [...seeds.entries()].sort((a, b) => b[1] - a[1] || +new Date(byId.get(b[0])!.createdAt) - +new Date(byId.get(a[0])!.createdAt)).map(([id]) => byId.get(id)!);
  const near = seeds.size ? recall(world.graph(), seeds, 12).map((r) => byId.get(r.id)).filter((e): e is Entity => !!e && !world.portrait.declined.has(e.id)) : [];
  const fallback = recent.length ? [] : [...world.things].sort((a, b) => +b.createdAt! - +a.createdAt!).map((t) => t.entity);
  return [...recent.slice(0, 6), ...near.slice(0, 6), ...fallback.slice(0, 8)];
}

/** What the person has not looked at for the longest time. */
function quiet(world: World, now: Date): Entity[] {
  const p = world.portrait;
  const idle = (id: string, created?: Date) => now.getTime() - (p.lastSeen.get(id) ?? created ?? new Date(0)).getTime();
  return world.things
    .filter((t) => !p.declined.has(t.id) && idle(t.id, t.createdAt) > 21 * DAY)
    .sort((a, b) => idle(b.id, b.createdAt) - idle(a.id, a.createdAt) || a.id.localeCompare(b.id))
    .slice(0, 12)
    .map((t) => t.entity);
}

/** Find in the archive; a question rarely matches as a phrase, so fall back to its longest words. */
async function find(workspaceId: string, words: string, locale: "ko" | "en"): Promise<Entity[]> {
  const r = await search(workspaceId, words, { locale, limit: 12 });
  let hits = [...r.direct, ...r.associated];
  if (!hits.length) {
    const parts = words.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2).sort((a, b) => b.length - a.length).slice(0, 4);
    for (const w of parts) {
      const rr = await search(workspaceId, w, { locale, limit: 8 });
      hits.push(...rr.direct, ...rr.associated);
      if (hits.length >= 8) break;
    }
  }
  const seen = new Set<string>();
  hits = hits.filter((h) => !seen.has(h.entity.id) && seen.add(h.entity.id));
  return hits.slice(0, 12).map((h) => h.entity);
}

/**
 * A few things the person could ask, made from their own archive: their present state, the thing they kept last,
 * a word that runs through what they keep, and what has gone quiet. Nothing when the archive is too small to answer.
 */
export async function suggestions(workspaceId: string, locale: "ko" | "en" = "ko"): Promise<string[]> {
  const world = await loadWorld(workspaceId);
  if (world.things.length < 3) return [];
  const ko = locale === "ko";
  const out = [ko ? "요즘 내가 끌리는 건?" : "What am I drawn to lately?"];
  const last = [...world.things].sort((a, b) => +b.createdAt! - +a.createdAt!).find((t) => t.kind !== "url" && t.kind !== "note" && t.kind !== "text" && t.title.length <= 40);
  if (last) out.push(ko ? `${last.title}와 닿는 것` : `What goes with ${last.title}?`);
  const word = [...world.portrait.facets.entries()].filter(([w, n]) => n >= 3 && w.length >= 2 && w.length <= 24 && !KIND_WORDS.has(w)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (word) out.push(ko ? `${word[0]} 보여줘` : `Show me ${word[0]}`);
  if (quiet(world, new Date()).length >= 3) out.push(ko ? "한동안 안 본 것" : "What haven't I looked at in a while?");
  return out;
}

export async function handleMessage(workspaceId: string, message: string, locale: "ko" | "en" = "ko"): Promise<AssistantReply> {
  const plan = planMessage(message);
  const reply: AssistantReply = { intent: plan.intent, saved: [], already: [], related: [], answer: [] };
  if (plan.intent === "ask") {
    const topic = plan.topic ?? "find";
    const now = new Date();
    if (topic === "lately") reply.answer = lately(await loadWorld(workspaceId), now);
    else if (topic === "quiet") reply.answer = quiet(await loadWorld(workspaceId), now);
    else reply.answer = await find(workspaceId, plan.subject ?? plan.question ?? "", locale);
    reply.question = plan.question;
    reply.topic = topic;
    const spoken = await speak(plan.question ?? "", reply.answer, locale, topic);
    if (spoken) {
      reply.text = spoken.text;
      reply.model = `${spoken.provider}/${spoken.model}`;
    }
    return reply;
  }

  const items = [...plan.items];
  // a sentence may name several things; the note is kept as written and the named things are added beside it
  const prose = items.filter((i): i is Extract<PlannedItem, { type: "note" }> => i.type === "note" && i.text.length <= 400);
  for (const n of prose) for (const x of await extractNamed(n.text)) items.push({ type: "lookup", query: x.title, hint: x.kind });

  for (const item of items.slice(0, 40)) {
    const cand = toCandidate(item);
    const dup = await existing(workspaceId, cand);
    if (dup) {
      reply.already.push(dup);
      continue;
    }
    const { entity } = await saveCandidate(workspaceId, cand, { rawInput: message });
    reply.saved.push(entity);
  }

  // what the new things touch in the person's world
  const anchor = [...reply.saved, ...reply.already].find((e) => e.kind !== "url") ?? reply.saved[0];
  if (anchor) {
    const mine = new Set([...reply.saved, ...reply.already].map((e) => e.id));
    const r = await search(workspaceId, anchor.title, { locale, limit: 8 });
    reply.related = [...r.associated, ...r.direct].map((h) => h.entity).filter((e) => !mine.has(e.id)).slice(0, 5);
  }
  return reply;
}
