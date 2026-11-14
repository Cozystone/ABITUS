/**
 * The assistant's first step is deterministic: read what the person dropped in and decide what it is, without a model.
 * A model may refine the plan afterwards (extracting several named things from one sentence), but it can only add
 * items whose titles appear verbatim in the message — it cannot invent what the person kept.
 */
import { classifyInput } from "@/lib/capture/classify";
import type { EntityKind } from "@/lib/db/schema";

export type PlannedItem =
  | { type: "url"; url: string }
  | { type: "quote"; text: string; author?: string }
  | { type: "note"; text: string }
  | { type: "lookup"; query: string; hint: EntityKind | "any" };

/**
 * What a question is about:
 *   lately — the person's present state ("what am I drawn to lately?")
 *   quiet  — what they have not looked at for a long time
 *   near   — what touches one named thing ("what goes with Paris, Texas?")
 *   find   — anything else: look it up in the archive
 */
export type AskTopic = "lately" | "quiet" | "near" | "find";

export interface Plan {
  intent: "save" | "ask";
  items: PlannedItem[];
  question?: string;
  topic?: AskTopic;
  /** for "near" and "find": the words to look for, without the question around them */
  subject?: string;
}

const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const ASK_RE = /[?？]\s*$|^(what|which|who|where|when|why|how|show|find|do i|did i|have i)\b|(뭐|무엇|어떤|어디|언제|누구|왜|어떻게|있어|있나|있었|찾아|보여줘|알려줘|뭐였)/i;
const LATELY_RE = /(요즘|요새|최근|lately|recently|these days|right now)/i;
const QUIET_RE = /(한동안|오랫동안|오래|잊고|안 본|못 본|a while|long time|forgot|haven't (looked|seen))/i;
const NEAR_KO = /^(.+?)(?:와|과|랑|이랑|하고)\s*(?:닿는|이어지는|비슷한|어울리는|같은 결의?)\s*(?:것|거)?[은는이가]?[?？]?\s*$/;
const NEAR_EN = /^what (?:touches|goes with|is (?:near|like|close to)|connects to) (.+?)[?？]?\s*$/i;

/** Decide what a question is about. Pure pattern matching; a model is never needed to route a question. */
export function askTopic(question: string): { topic: AskTopic; subject?: string } {
  const q = question.trim();
  const near = NEAR_KO.exec(q) ?? NEAR_EN.exec(q);
  if (near) return { topic: "near", subject: near[1].trim().replace(/^["“'‘]|["”'’]$/g, "") };
  if (QUIET_RE.test(q)) return { topic: "quiet" };
  if (LATELY_RE.test(q)) return { topic: "lately" };
  return { topic: "find", subject: q.replace(/[?？]\s*$/, "") };
}


const isSentence = (l: string) => /[.!?。…]$/.test(l) || l.length > 60;

export function planMessage(raw: string): Plan {
  const text = raw.replace(/\r/g, "").trim();
  if (!text) return { intent: "save", items: [] };
  const urls = text.match(URL_RE) ?? [];
  const withoutUrls = text.replace(URL_RE, " ").trim();
  // a question about the archive: no links, and it reads like one
  const single = !urls.length && text.length <= 200 && !text.includes("\n");
  // a short line about what has gone quiet is a question even without a question mark ("한동안 안 본 것")
  if (single && (ASK_RE.test(text) || NEAR_KO.test(text) || NEAR_EN.test(text) || (text.length <= 40 && QUIET_RE.test(text)))) return { intent: "ask", items: [], question: text, ...askTopic(text) };

  const items: PlannedItem[] = urls.map((url) => ({ type: "url" as const, url: url.replace(/[),.;]+$/, "") }));
  const lines = withoutUrls.split("\n").map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean);
  if (!lines.length) return { intent: "save", items };

  // several short lines without sentence punctuation read as a list of things; anything else is one piece of writing
  const list = lines.length >= 2 && lines.every((l) => !isSentence(l));
  const units = list ? lines : [lines.join("\n")];
  for (const u of units) {
    const c = classifyInput(u);
    if (c.type === "quote") items.push({ type: "quote", text: c.text, author: c.author });
    else if (c.type === "text") items.push({ type: "note", text: c.text });
    else if (c.type === "lookup") items.push(u.includes("\n") || isSentence(u) ? { type: "note", text: u } : { type: "lookup", query: c.query, hint: c.hint });
    else if (c.type === "url") items.push({ type: "url", url: c.url });
  }
  return { intent: "save", items };
}

/** Keep only model-extracted items that the person actually wrote (title must appear in the message). */
export function acceptExtracted(message: string, extracted: { kind?: string; title?: string }[], kinds: readonly string[]): { kind: EntityKind; title: string }[] {
  const hay = message.toLowerCase();
  const out: { kind: EntityKind; title: string }[] = [];
  const seen = new Set<string>();
  for (const x of extracted) {
    const title = (x.title ?? "").trim();
    if (title.length < 2 || title.length > 120) continue;
    if (!hay.includes(title.toLowerCase())) continue;
    if (seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    out.push({ kind: (kinds.includes(x.kind ?? "") ? x.kind : "object") as EntityKind, title });
  }
  return out.slice(0, 12);
}
