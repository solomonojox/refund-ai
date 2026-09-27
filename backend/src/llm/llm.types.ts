export type LlmErrorKind =
  | 'rate_limit'
  | 'timeout'
  | 'network'
  | 'http'
  | 'blocked'
  | 'bad_output'
  | 'circuit_open';

export class LlmError extends Error {
  constructor(readonly kind: LlmErrorKind, message: string, readonly status?: number) {
    super(message);
    this.name = 'LlmError';
  }
}

export interface LlmJsonRequest {
  system: string;
  user: string;
  /** JSON Schema (Gemini-supported subset) the response must satisfy. */
  schema: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface LlmJsonResult {
  json: unknown;
  model: string;
  latencyMs: number;
  attempts: number;
  usage?: { input?: number; output?: number; thoughts?: number };
}

/** Provider-agnostic contract. Adding OpenAI/Anthropic later means implementing this one method. */
export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  generateJson(req: LlmJsonRequest): Promise<LlmJsonResult>;
  status(): { circuitOpen: boolean };
}

/** Injection token. Resolves to `null` when no API key is configured (rules-only mode). */
export const LLM_CLIENT = Symbol('LLM_CLIENT');
