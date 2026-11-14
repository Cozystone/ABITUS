/**
 * The assistant: one place to hand things over. It files what it is given (links, lines, names, lists), answers
 * questions from the person's own archive, and brings up what the new things touch. Identification and covers happen
 * in the background (lib/enrich). A language model, when one is configured, only helps to pick named things out of a
 * sentence; it never adds anything the person did not write.
 */
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { ENTITY_KINDS, type Entity } from "@/lib/db/schema";
import type { EntityCandidate } from "@/lib/providers/types";
import { saveCandidate } from "@/lib/capture";
import { getAiProvider } from "@/lib/ai/providers";
import { search } from "@/lib/search";
import { acceptExtracted, planMessage, type PlannedItem } from "./plan";

export interface AssistantReply {
  intent: "save" | "ask";
  saved: Entity[];
  already: Entity[];
  related: Entity[];
  answer: Entity[];
  question?: string;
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

/** Ask the model (if any) which named things a sentence mentions; accepted only when written verbatim by the person. */
async function extractNamed(message: string): Promise<{ kind: Entity["kind"]; title: string }[]> {
  try {
    const ai = await getAiProvider();
    if (ai.id === "none") return [];
    const res = await Promise.race([
      ai.complete({
        system: `You pick out named cultural things from a person's note: films, albums, songs, artists, people, places, objects, brands, artworks, food. Return ONLY JSON {"items":[{"kind":"film|music|album|artist|person|place|object|brand|artwork|food","title":"exact words from the note"}]}. Titles must be copied exactly from the note. If none, return {"items":[]}.`,
        user: message,
        json: true,
        maxTokens: 400,
      }),
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ]);
    if (!res) return [];
    const m = /\{[\s\S]*\}/.exec(res.text);
    if (!m) return [];
    const parsed = JSON.parse(m[0]) as { items?: { kind?: string; title?: string }[] };
    return acceptExtracted(message, parsed.items ?? [], ENTITY_KINDS);
  } catch {
    return [];
  }
}

export async function handleMessage(workspaceId: string, message: string, locale: "ko" | "en" = "ko"): Promise<AssistantReply> {
  const plan = planMessage(message);
  const reply: AssistantReply = { intent: plan.intent, saved: [], already: [], related: [], answer: [] };
  if (plan.intent === "ask") {
    const r = await search(workspaceId, plan.question ?? "", { locale, limit: 12 });
    // a question rarely matches as a phrase: fall back to its longest words
    let hits = [...r.direct, ...r.associated];
    if (!hits.length) {
      const words = (plan.question ?? "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2).sort((a, b) => b.length - a.length).slice(0, 4);
      for (const w of words) {
        const rr = await search(workspaceId, w, { locale, limit: 8 });
        hits.push(...rr.direct, ...rr.associated);
        if (hits.length >= 8) break;
      }
    }
    const seen = new Set<string>();
    hits = hits.filter((h) => !seen.has(h.entity.id) && seen.add(h.entity.id));
    reply.answer = hits.slice(0, 12).map((h) => h.entity);
    reply.question = plan.question;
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
