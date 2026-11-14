/**
 * The assistant's model: the one place where the assistant talks to a language model. Everything else in the
 * assistant is deterministic, so replacing the model is a configuration change:
 *
 *   MOTIVE_ASSISTANT_PROVIDER = openai | anthropic | ollama | none
 *   MOTIVE_ASSISTANT_MODEL    = the provider's model id
 *   (OPENAI_API_KEY / OPENAI_BASE_URL, ANTHROPIC_API_KEY, OLLAMA_URL as the provider needs)
 *
 * Two jobs, both bounded by the person's own data:
 *   extractNamed: pick named things out of a sentence; only titles the person wrote are accepted (plan.ts)
 *   answer: one or two sentences about things already found in the archive; it is given nothing else, and it only
 *           runs when the assistant was given a model of its own.
 */
import "server-only";
import { ENTITY_KINDS, type Entity } from "@/lib/db/schema";
import { assistantConfigured, getAiProvider } from "@/lib/ai/providers";
import { acceptExtracted } from "./plan";

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export async function extractNamed(message: string): Promise<{ kind: Entity["kind"]; title: string }[]> {
  try {
    const ai = await getAiProvider("assistant");
    if (ai.id === "none") return [];
    const res = await within(
      ai.complete({
        system: `You pick out named cultural things from a person's note: films, albums, songs, artists, people, places, objects, brands, artworks, food. Return ONLY JSON {"items":[{"kind":"film|music|album|artist|person|place|object|brand|artwork|food","title":"exact words from the note"}]}. Titles must be copied exactly from the note. If none, return {"items":[]}.`,
        user: message,
        json: true,
        maxTokens: 400,
      }),
      8000,
    );
    if (!res) return [];
    const m = /\{[\s\S]*\}/.exec(res.text);
    if (!m) return [];
    const parsed = JSON.parse(m[0]) as { items?: { kind?: string; title?: string }[] };
    return acceptExtracted(message, parsed.items ?? [], ENTITY_KINDS);
  } catch {
    return [];
  }
}

export interface Spoken {
  text: string;
  provider: string;
  model: string;
}

/** A short spoken answer about `found`. Null when the assistant has no model of its own, or the model is slow or fails. */
export async function answer(question: string, found: Entity[], locale: "ko" | "en"): Promise<Spoken | null> {
  if (!assistantConfigured() || !found.length) return null;
  try {
    const ai = await getAiProvider("assistant");
    if (ai.id === "none") return null;
    const list = found
      .slice(0, 12)
      .map((e) => `- ${e.title} (${e.kind}${e.year ? `, ${e.year}` : ""})${e.subtitle ? `: ${e.subtitle}` : ""}${e.tags?.length ? ` [${e.tags.slice(0, 5).join(", ")}]` : ""}`)
      .join("\n");
    const res = await within(
      ai.complete({
        system: `You are a personal assistant for one person's archive of things they love. Answer their question in ${locale === "ko" ? "Korean, in a plain friendly register" : "English"}, in one or two short sentences. Use ONLY the items listed; name them exactly as written. Do not add facts, opinions about the person, or suggestions from outside the list.`,
        user: `Question: ${question}\n\nFrom their archive:\n${list}`,
        maxTokens: 220,
      }),
      15000,
    );
    const text = res?.text.trim();
    return text && res ? { text: text.slice(0, 600), provider: res.provider, model: res.model } : null;
  } catch {
    return null;
  }
}
