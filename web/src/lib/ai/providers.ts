import type { AiProvider, EmbeddingProvider, AiTextRequest, AiTextResponse } from "./types";
import { AiUnavailableError } from "./types";

/* ---------- Anthropic ---------- */
class AnthropicProvider implements AiProvider {
  id = "anthropic";
  model = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5";
  async available() {
    return !!process.env.ANTHROPIC_API_KEY;
  }
  async complete(req: AiTextRequest): Promise<AiTextResponse> {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const res = await client.messages.create({
      model: this.model,
      max_tokens: req.maxTokens ?? 1500,
      system: req.system,
      messages: [{ role: "user", content: req.user }],
    });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    return { text, provider: this.id, model: res.model, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  }
}

/* ---------- OpenAI-compatible (OpenAI, or any server that speaks /chat/completions) ---------- */
/** No SDK: one HTTPS call. The model id is never guessed — it must be set in OPENAI_MODEL (or passed in). */
export class OpenAICompatibleProvider implements AiProvider {
  id = "openai";
  model: string;
  constructor(model?: string) {
    this.model = model ?? process.env.OPENAI_MODEL ?? "";
  }
  private base() {
    return (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
  }
  async available() {
    return !!process.env.OPENAI_API_KEY && !!this.model;
  }
  async complete(req: AiTextRequest): Promise<AiTextResponse> {
    const r = await fetch(`${this.base()}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: this.model,
        max_completion_tokens: req.maxTokens ?? 1500,
        response_format: req.json ? { type: "json_object" } : undefined,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error(`OpenAI-compatible error ${r.status}`);
    const j = (await r.json()) as { model?: string; choices: { message: { content: string | null } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    return { text: j.choices[0]?.message.content ?? "", provider: this.id, model: j.model ?? this.model, inputTokens: j.usage?.prompt_tokens, outputTokens: j.usage?.completion_tokens };
  }
}

/* ---------- Gemini (Google AI, generateContent) ---------- */
/** One HTTPS call to the Generative Language API. The model id comes from GEMINI_MODEL (or is passed in); never guessed. */
export class GeminiProvider implements AiProvider {
  id = "gemini";
  model: string;
  constructor(model?: string) {
    this.model = model ?? process.env.GEMINI_MODEL ?? "";
  }
  async available() {
    return !!process.env.GEMINI_API_KEY && !!this.model;
  }
  async complete(req: AiTextRequest): Promise<AiTextResponse> {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: [{ text: req.user }] }],
        // models that think before answering spend output tokens on it; leave room so the answer is not cut off
        generationConfig: { maxOutputTokens: Math.max(1024, (req.maxTokens ?? 1500) * 3), temperature: 0.4, responseMimeType: req.json ? "application/json" : undefined },
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error(`Gemini error ${r.status}`);
    const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; modelVersion?: string; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };
    const text = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    return { text, provider: this.id, model: j.modelVersion ?? this.model, inputTokens: j.usageMetadata?.promptTokenCount, outputTokens: j.usageMetadata?.candidatesTokenCount };
  }
}

/* ---------- Ollama (local) ---------- */
const OLLAMA = () => process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";

export class OllamaProvider implements AiProvider {
  id = "ollama";
  model: string;
  constructor(model?: string) {
    this.model = model ?? process.env.OLLAMA_MODEL ?? "llama3.1";
  }
  async available() {
    try {
      const r = await fetch(`${OLLAMA()}/api/tags`, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) return false;
      const j = (await r.json()) as { models?: { name: string }[] };
      return (j.models ?? []).some((m) => m.name.startsWith(this.model));
    } catch {
      return false;
    }
  }
  async complete(req: AiTextRequest): Promise<AiTextResponse> {
    const r = await fetch(`${OLLAMA()}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        format: req.json ? "json" : undefined,
        // reasoning models (gpt-oss) spend their whole budget thinking unless told otherwise; "low" keeps answers fast
        // and leaves room for the JSON. Other models do not accept the field.
        think: /gpt-oss/i.test(this.model) ? "low" : undefined,
        options: { num_ctx: 8192, num_predict: req.maxTokens ?? 1800, temperature: 0.4 },
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      }),
      signal: AbortSignal.timeout(180000),
    });
    if (!r.ok) throw new Error(`Ollama error ${r.status}`);
    const j = (await r.json()) as { message: { content: string }; prompt_eval_count?: number; eval_count?: number };
    return { text: j.message.content, provider: this.id, model: this.model, inputTokens: j.prompt_eval_count, outputTokens: j.eval_count };
  }
}

class OllamaEmbeddings implements EmbeddingProvider {
  id = "ollama";
  model = process.env.OLLAMA_EMBED_MODEL ?? "nomic-embed-text";
  dimensions = 768;
  async available() {
    try {
      const r = await fetch(`${OLLAMA()}/api/tags`, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) return false;
      const j = (await r.json()) as { models?: { name: string }[] };
      return (j.models ?? []).some((m) => m.name.startsWith(this.model));
    } catch {
      return false;
    }
  }
  async embed(texts: string[]): Promise<number[][]> {
    const r = await fetch(`${OLLAMA()}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.model, input: texts }),
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error(`Ollama embed error ${r.status}`);
    const j = (await r.json()) as { embeddings: number[][] };
    return j.embeddings;
  }
}

/* ---------- none ---------- */
class NoneProvider implements AiProvider {
  id = "none";
  model = "none";
  async available() {
    return false;
  }
  async complete(): Promise<AiTextResponse> {
    throw new AiUnavailableError();
  }
}

class NoneEmbeddings implements EmbeddingProvider {
  id = "none";
  model = "none";
  dimensions = 0;
  async available() {
    return false;
  }
  async embed(): Promise<number[][]> {
    throw new AiUnavailableError();
  }
}

/**
 * Every text provider the product knows, by id. Adding a model vendor is one class above and one line here;
 * nothing else in the product names a vendor.
 */
const TEXT_PROVIDERS: Record<string, (model?: string) => AiProvider> = {
  anthropic: (m) => Object.assign(new AnthropicProvider(), m ? { model: m } : {}),
  openai: (m) => new OpenAICompatibleProvider(m),
  gemini: (m) => new GeminiProvider(m),
  ollama: (m) => new OllamaProvider(m),
};

/**
 * What the model is used for. Each role can run on its own provider and model:
 *   interpret — reading patterns in the archive (MOTIVE_AI_PROVIDER, the provider's own *_MODEL)
 *   assistant — the assistant bar (MOTIVE_ASSISTANT_PROVIDER, MOTIVE_ASSISTANT_MODEL); falls back to interpret
 */
export type AiRole = "interpret" | "assistant";

const cachedText = new Map<AiRole, { at: number; p: AiProvider }>();
let cachedEmbed: { at: number; p: EmbeddingProvider } | null = null;
const TTL = 30_000;

/** Whether the assistant was given a model of its own (only then does it write answers in prose). */
export function assistantConfigured(): boolean {
  const id = process.env.MOTIVE_ASSISTANT_PROVIDER;
  return !!id && id !== "none" && id in TEXT_PROVIDERS;
}

/** Resolve the text provider for a role: the explicit setting, else anthropic → openai → ollama → none. */
export async function getAiProvider(role: AiRole = "interpret"): Promise<AiProvider> {
  const hit = cachedText.get(role);
  if (hit && Date.now() - hit.at < TTL) return hit.p;
  const own = role === "assistant" ? process.env.MOTIVE_ASSISTANT_PROVIDER : undefined;
  const forced = own ?? process.env.MOTIVE_AI_PROVIDER;
  const model = own ? process.env.MOTIVE_ASSISTANT_MODEL || undefined : undefined;
  const order: AiProvider[] = forced === "none" ? [] : forced && forced in TEXT_PROVIDERS ? [TEXT_PROVIDERS[forced](model)] : [TEXT_PROVIDERS.anthropic(), TEXT_PROVIDERS.openai(), TEXT_PROVIDERS.ollama()];
  for (const p of order) {
    if (await p.available()) {
      cachedText.set(role, { at: Date.now(), p });
      return p;
    }
  }
  const none = new NoneProvider();
  cachedText.set(role, { at: Date.now() - TTL + 3000, p: none }); // negative result expires in 3 s
  return none;
}

export async function getEmbeddingProvider(): Promise<EmbeddingProvider> {
  if (cachedEmbed && Date.now() - cachedEmbed.at < TTL) return cachedEmbed.p;
  const p = new OllamaEmbeddings();
  const ok = await p.available();
  const chosen = ok ? p : new NoneEmbeddings();
  cachedEmbed = { at: ok ? Date.now() : Date.now() - TTL + 3000, p: chosen }; // negative result expires in 3 s
  return chosen;
}

/** Evaluation helper: a specific local Ollama model, bypassing the cached default (used by Gate 4 model comparison). */
export async function getOllamaProviderFor(model: string): Promise<AiProvider | null> {
  const p = new OllamaProvider(model);
  return (await p.available()) ? p : null;
}

export async function aiStatus(): Promise<{ text: { provider: string; model: string }; assistant: { provider: string; model: string; prose: boolean }; embeddings: { provider: string; model: string } }> {
  const [t, a, e] = await Promise.all([getAiProvider(), getAiProvider("assistant"), getEmbeddingProvider()]);
  return { text: { provider: t.id, model: t.model }, assistant: { provider: a.id, model: a.model, prose: assistantConfigured() && a.id !== "none" }, embeddings: { provider: e.id, model: e.model } };
}
