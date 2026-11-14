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

let cachedText: { at: number; p: AiProvider } | null = null;
let cachedEmbed: { at: number; p: EmbeddingProvider } | null = null;
const TTL = 30_000;

/** Resolve the first available text provider: explicit MOTIVE_AI_PROVIDER, else anthropic → ollama → none. */
export async function getAiProvider(): Promise<AiProvider> {
  if (cachedText && Date.now() - cachedText.at < TTL) return cachedText.p;
  const forced = process.env.MOTIVE_AI_PROVIDER;
  const order: AiProvider[] = forced === "ollama" ? [new OllamaProvider()] : forced === "anthropic" ? [new AnthropicProvider()] : forced === "none" ? [] : [new AnthropicProvider(), new OllamaProvider()];
  for (const p of order) if (await p.available()) return (cachedText = { at: Date.now(), p }).p;
  return (cachedText = { at: Date.now() - TTL + 3000, p: new NoneProvider() }).p; // negative result expires in 3 s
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

export async function aiStatus(): Promise<{ text: { provider: string; model: string }; embeddings: { provider: string; model: string } }> {
  const [t, e] = await Promise.all([getAiProvider(), getEmbeddingProvider()]);
  return { text: { provider: t.id, model: t.model }, embeddings: { provider: e.id, model: e.model } };
}
