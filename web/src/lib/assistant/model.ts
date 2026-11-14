/**
 * The assistant's model: the one place where the assistant talks to a language model. Everything else in the
 * assistant is deterministic, so replacing the model is a configuration change:
 *
 *   MOTIVE_ASSISTANT_PROVIDER = gemini | openai | anthropic | ollama | none
 *   MOTIVE_ASSISTANT_MODEL    = the provider's model id
 *   (GEMINI_API_KEY, OPENAI_API_KEY / OPENAI_BASE_URL, ANTHROPIC_API_KEY, OLLAMA_URL as the provider needs)
 *
 * Two jobs, both bounded by the person's own data:
 *   extractNamed: pick named things out of a sentence; only titles the person wrote are accepted (plan.ts)
 *   answer: one or two sentences about things already found in the archive; it is given nothing else, and it only
 *           runs when the assistant was given a model of its own.
 */
import "server-only";
import { ENTITY_KINDS, type Entity } from "@/lib/db/schema";
import { assistantConfigured, getAiProvider } from "@/lib/ai/providers";
import { acceptExtracted, type AskTopic } from "./plan";
import { grounded } from "./ground";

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
/** What the listed items are, for each kind of question, so the model does not have to guess. */
const HOW: Record<AskTopic, string> = {
  lately: "The items are what the person kept or liked most recently, followed by what those bring to mind in their archive. Say what they have been drawn to lately.",
  quiet: "The items are things the person kept long ago and has not looked at since. Bring a few of them back to mind.",
  near: "The first item may be the thing they asked about; the rest are what their own archive connects to it. Name the ones that go with it.",
  find: "The items are what their archive holds for the question, closest first. Answer the question from them.",
};

export async function answer(question: string, found: Entity[], locale: "ko" | "en", topic: AskTopic = "find"): Promise<Spoken | null> {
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
        system: [
          "You are the personal assistant for one person's archive of things they love.",
          `Answer in ${locale === "ko" ? "Korean, in polite 해요체 (never 반말)" : "English"}, in one or two short sentences, like a secretary who knows the archive well.`,
          HOW[topic],
          "Use ONLY the items listed. Mention at most three, by title only (no kind, year or brackets). Write every title exactly as listed, in its original language; never translate a title. Do not add facts, do not describe the person or their taste, do not praise, do not recommend anything that is not listed, do not say how you found the items, and add no closing remark: stop once the items are named.",
        ].join(" "),
        user: `Question: ${question}\n\nFrom their archive:\n${list}`,
        maxTokens: 220,
      }),
      15000,
    );
    const text = res ? grounded(res.text, found) : "";
    return text && res ? { text, provider: res.provider, model: res.model } : null;
  } catch {
    return null;
  }
}
