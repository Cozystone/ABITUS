/**
 * AI provider abstraction. Every output records `provider` and `model` so the UI can say what produced it.
 * `none` is a legitimate provider: it returns nothing and the product falls back to rule-based reasoning.
 */
export interface AiTextRequest {
  system: string;
  user: string;
  maxTokens?: number;
  json?: boolean;
}

export interface AiTextResponse {
  text: string;
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface AiProvider {
  readonly id: string;
  readonly model: string;
  available(): Promise<boolean>;
  complete(req: AiTextRequest): Promise<AiTextResponse>;
}

export interface EmbeddingProvider {
  readonly id: string;
  readonly model: string;
  readonly dimensions: number;
  available(): Promise<boolean>;
  embed(texts: string[]): Promise<number[][]>;
}

export class AiUnavailableError extends Error {
  constructor(msg = "No AI provider is configured") {
    super(msg);
    this.name = "AiUnavailableError";
  }
}
