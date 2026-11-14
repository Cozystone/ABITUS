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

export interface Plan {
  intent: "save" | "ask";
  items: PlannedItem[];
  question?: string;
}

const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const ASK_RE = /[?？]\s*$|^(what|which|who|where|when|why|how|show|find|do i|did i|have i)\b|(뭐|무엇|어떤|어디|언제|누구|왜|어떻게|있어|있나|있었|찾아|보여줘|알려줘|뭐였)/i;

const isSentence = (l: string) => /[.!?。…]$/.test(l) || l.length > 60;

export function planMessage(raw: string): Plan {
  const text = raw.replace(/\r/g, "").trim();
  if (!text) return { intent: "save", items: [] };
  const urls = text.match(URL_RE) ?? [];
  const withoutUrls = text.replace(URL_RE, " ").trim();
  // a question about the archive: no links, and it reads like one
  if (!urls.length && ASK_RE.test(text) && text.length <= 200 && !text.includes("\n")) return { intent: "ask", items: [], question: text };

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
