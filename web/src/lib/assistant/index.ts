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
import { answer as speak, decide, extractNamed } from "./model";
import { assistantConfigured } from "@/lib/ai/providers";
import { VIEWS, type Action } from "./actions";
import { trends } from "@/lib/engine/trends";
import { discover } from "@/lib/services/discover";
import { ensureDefaultCanvas, applyCanvasBatch } from "@/lib/services/workspace";
import { getProfile, saveProfile } from "@/lib/profile";
import { runSync } from "@/lib/connect/sync";
import { newId } from "@/lib/ids";
import { planMessage, type AskTopic, type PlannedItem } from "./plan";

/** Something for the page to do after the reply: go somewhere, open a kept thing, reload what it shows. */
export type ClientStep = { type: "navigate"; href: string } | { type: "open"; id: string } | { type: "refresh" };

export interface AssistantReply {
  /** save: things were handed over · ask: a question about the archive · act: the assistant operated the app · chat: it only spoke */
  intent: "save" | "ask" | "act" | "chat";
  /** what the page should do next, in order */
  steps?: ClientStep[];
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

/** The kept thing a few words point at: the closest match by its words, or nothing. */
async function pick(workspaceId: string, words: string, locale: "ko" | "en"): Promise<Entity | null> {
  const r = await search(workspaceId, words, { locale, limit: 4 });
  return r.direct[0]?.entity ?? null;
}

/** Keep things the person handed over; what is already there is not kept twice. */
async function keep(workspaceId: string, items: PlannedItem[], raw: string, reply: AssistantReply): Promise<void> {
  for (const item of items.slice(0, 40)) {
    const cand = toCandidate(item);
    const dup = await existing(workspaceId, cand);
    if (dup) reply.already.push(dup);
    else reply.saved.push((await saveCandidate(workspaceId, cand, { rawInput: raw })).entity);
  }
}

/**
 * Carry out what the model chose. Each action is one of the assistant's own (actions.ts), already checked; the
 * sentences returned here are written by the app, not the model, so they say exactly what was done.
 */
async function act(workspaceId: string, actions: Action[], message: string, locale: "ko" | "en", reply: AssistantReply): Promise<string[]> {
  const ko = locale === "ko";
  const said: string[] = [];
  const steps = (reply.steps ??= []);
  const now = new Date();
  for (const a of actions) {
    switch (a.do) {
      case "keep":
        await keep(workspaceId, a.items.map((query) => ({ type: "lookup" as const, query, hint: "any" as const })), message, reply);
        break;
      case "note":
        await keep(workspaceId, [{ type: "note", text: a.text }], message, reply);
        break;
      case "find":
        reply.answer.push(...(await find(workspaceId, a.query, locale)));
        reply.topic = "find";
        break;
      case "near":
        reply.answer.push(...(await find(workspaceId, a.subject, locale)));
        reply.topic = "near";
        break;
      case "lately":
        reply.answer.push(...lately(await loadWorld(workspaceId), now));
        reply.topic = "lately";
        break;
      case "quiet":
        reply.answer.push(...quiet(await loadWorld(workspaceId), now));
        reply.topic = "quiet";
        break;
      case "trends": {
        const world = await loadWorld(workspaceId);
        const t = trends(world.things, now, { skip: KIND_WORDS });
        const names = (list: typeof t.rising) => list.filter((x) => x.type === "word").slice(0, 3).map((x) => x.label);
        const up = names(t.rising);
        const down = names(t.fading);
        if (!up.length && !down.length) said.push(ko ? "아직 달라진 흐름이 보이지 않아요." : "No clear change yet.");
        else {
          if (up.length) said.push(ko ? `요즘 늘어난 건 ${up.join(", ")}이에요.` : `More lately: ${up.join(", ")}.`);
          if (down.length) said.push(ko ? `뜸해진 건 ${down.join(", ")}이에요.` : `Less lately: ${down.join(", ")}.`);
          const byId = new Map(world.things.map((x) => [x.id, x.entity]));
          const first = t.rising.find((x) => x.type === "word") ?? t.fading.find((x) => x.type === "word");
          reply.answer.push(...(first?.ids ?? []).slice(0, 8).map((id) => byId.get(id)).filter((e): e is Entity => !!e));
        }
        break;
      }
      case "open":
        steps.push({ type: "navigate", href: VIEWS[a.view] });
        break;
      case "show": {
        const e = await pick(workspaceId, a.item, locale);
        if (e) steps.push({ type: "open", id: e.id });
        else said.push(ko ? `${a.item}은(는) 아직 없어요.` : `${a.item} is not in your archive.`);
        break;
      }
      case "board": {
        const e = await pick(workspaceId, a.item, locale);
        if (!e) {
          said.push(ko ? `${a.item}은(는) 아직 없어요.` : `${a.item} is not in your archive.`);
          break;
        }
        const canvas = await ensureDefaultCanvas(workspaceId);
        const text = e.kind === "text" || e.kind === "note";
        await applyCanvasBatch(workspaceId, canvas.id, {
          creates: [{ id: newId("obj"), canvasId: canvas.id, entityId: e.id, kind: "entity", x: 80 + Math.random() * 500, y: 80 + Math.random() * 300, w: text ? 320 : 240, h: text ? 200 : 280, rotation: 0, zIndex: 0, parentId: null, props: {} }],
        });
        reply.answer.push(e);
        said.push(ko ? `${e.title}을(를) 보드에 올렸어요.` : `${e.title} is on the board.`);
        steps.push({ type: "refresh" });
        break;
      }
      case "like": {
        const e = await pick(workspaceId, a.item, locale);
        if (!e) {
          said.push(ko ? `${a.item}은(는) 아직 없어요.` : `${a.item} is not in your archive.`);
          break;
        }
        const db = await getDb();
        await db.insert(schema.tasteSignals).values({ id: newId("sig"), workspaceId, entityId: e.id, kind: "liked", weight: 1 });
        reply.answer.push(e);
        said.push(ko ? `${e.title}, 좋아요로 남겼어요.` : `Noted that you like ${e.title}.`);
        break;
      }
      case "discover": {
        const r = await discover(workspaceId, { unseenShare: a.unseen });
        said.push(r.items.length ? (ko ? `새로 ${r.items.length}개를 찾아뒀어요.` : `Found ${r.items.length} new things.`) : ko ? "지금은 새로 찾은 게 없어요." : "Nothing new right now.");
        steps.push({ type: "navigate", href: VIEWS.discover });
        break;
      }
      case "sync":
        try {
          const r = await runSync(workspaceId, a.provider);
          said.push(ko ? `${a.provider}에서 ${r.new}개를 새로 가져왔어요.` : `Pulled ${r.new} new from ${a.provider}.`);
          steps.push({ type: "refresh" });
        } catch {
          said.push(ko ? `${a.provider}는 아직 연결돼 있지 않아요.` : `${a.provider} is not connected yet.`);
          steps.push({ type: "navigate", href: VIEWS.connect });
        }
        break;
      case "profile": {
        const cur = (await getProfile(workspaceId)).profile;
        const handle = a.handle ?? cur?.handle;
        if (!handle) {
          said.push(ko ? "먼저 쓸 ID를 알려주세요." : "Tell me the ID you want first.");
          steps.push({ type: "navigate", href: VIEWS.settings });
          break;
        }
        const r = await saveProfile(workspaceId, { handle, bio: a.bio ?? cur?.bio ?? null, isPublic: a.public ?? cur?.isPublic ?? false });
        if ("ok" in r && r.ok) said.push(ko ? `ABITUS ID는 @${handle}, ${(a.public ?? cur?.isPublic) ? "공개" : "비공개"}예요.` : `Your ABITUS ID is @${handle}, ${(a.public ?? cur?.isPublic) ? "public" : "private"}.`);
        else said.push(ko ? "그 ID는 쓸 수 없어요." : "That ID cannot be used.");
        break;
      }
    }
  }
  const seen = new Set<string>();
  reply.answer = reply.answer.filter((e) => !seen.has(e.id) && seen.add(e.id)).slice(0, 12);
  return said;
}

/** What the model is told about the person's world before it chooses: sizes and a few titles, nothing more. */
async function context(workspaceId: string): Promise<{ count: number; recent: string[]; connected: string[] }> {
  const db = await getDb();
  const [recent, accounts, [{ n }]] = await Promise.all([
    db.select({ title: schema.entities.title }).from(schema.entities).where(and(eq(schema.entities.workspaceId, workspaceId), sql`${schema.entities.deletedAt} IS NULL`, sql`coalesce((${schema.entities.attributes}->>'isFactNode')::boolean, false) = false`)).orderBy(sql`${schema.entities.createdAt} DESC`).limit(6),
    db.select({ provider: schema.connectedAccounts.provider, status: schema.connectedAccounts.status }).from(schema.connectedAccounts).where(eq(schema.connectedAccounts.workspaceId, workspaceId)),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.entities).where(and(eq(schema.entities.workspaceId, workspaceId), sql`${schema.entities.deletedAt} IS NULL`)),
  ]);
  return { count: n, recent: recent.map((r) => r.title.slice(0, 60)), connected: accounts.filter((a) => a.status === "connected").map((a) => a.provider) };
}

/**
 * One message in, one reply out. Links, lists, quotes and "kind: name" lines are filed by the rules at once: they
 * are unambiguous and need no model. Everything else goes to the assistant's model, which chooses what to do; if
 * there is no model, or it does not answer, the rules decide as before.
 */
export async function handleMessage(workspaceId: string, message: string, locale: "ko" | "en" = "ko", onScreen: string[] = []): Promise<AssistantReply> {
  const plan = planMessage(message);
  // several lines are a piece of writing or a list handed over, not a request
  // a bare name with nothing around it ("Kind of Blue") is a thing handed over: no model is needed to see that
  const bare = plan.items.length === 1 && plan.items[0].type === "lookup" && !/(줘|해줘|줄래|주세요|해봐|please|open|show|go to)\s*[.!]?$/i.test(message.trim());
  const obvious = plan.intent === "save" && (bare || message.trim().includes("\n") || plan.items.some((i) => i.type === "url" || i.type === "quote") || plan.items.length > 1 || /^\s*[a-z가-힣]{2,12}\s*:\s*\S/i.test(message));
  if (!obvious) {
    const d = await decide(message, { locale, onScreen, ...(await context(workspaceId)) });
    if (d) {
      const reply: AssistantReply = { intent: "chat", saved: [], already: [], related: [], answer: [], model: d.model };
      const said = await act(workspaceId, d.actions, message, locale, reply);
      const asked = d.actions.some((a) => ["find", "near", "lately", "quiet"].includes(a.do));
      reply.intent = reply.saved.length || reply.already.length ? "save" : asked ? "ask" : d.actions.length ? "act" : "chat";
      if (asked) reply.question = message;
      // what was done is said by the app; what was found is spoken from the results; only small talk is the model's own
      const spoken = asked && !said.length ? await speak(message, reply.answer, locale, reply.topic ?? "find") : null;
      reply.text = said.length ? said.join(" ") : (spoken?.text ?? (d.actions.length ? undefined : d.say || undefined));
      if (reply.saved.length || reply.already.length) {
        const anchor = [...reply.saved, ...reply.already].find((e) => e.kind !== "url");
        if (anchor) {
          const mine = new Set([...reply.saved, ...reply.already].map((e) => e.id));
          const r = await search(workspaceId, anchor.title, { locale, limit: 8 });
          reply.related = [...r.associated, ...r.direct].map((h) => h.entity).filter((e) => !mine.has(e.id)).slice(0, 5);
        }
      }
      return reply;
    }
    // the assistant has a model but it did not answer: a sentence is not quietly filed as a note in its place
    if (assistantConfigured() && plan.intent === "save" && plan.items.length === 1 && plan.items[0].type === "note")
      return { intent: "chat", saved: [], already: [], related: [], answer: [], text: locale === "ko" ? "지금은 답하기 어려워요. 잠시 뒤에 다시 말씀해 주세요." : "I can't answer right now. Please try again in a moment." };
  }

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
