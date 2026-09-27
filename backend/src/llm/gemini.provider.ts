import { LlmError, LlmJsonRequest, LlmJsonResult, LlmProvider } from './llm.types';

export interface GeminiOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  /** Longest server-suggested wait we are willing to sit through (free tier often says "retry in 30s"). */
  maxRetryWaitMs?: number;
  /** Optional: minimal | low | medium | high. Omitted by default because not every model accepts it. */
  thinkingLevel?: string;
  breakerThreshold?: number;
  breakerCooldownMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const BLOCKED_FINISH = new Set(['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY']);

/**
 * Gemini `generateContent` client with JSON-schema output, bounded retries, a per-call timeout
 * and a small circuit breaker so a flaky/rate-limited API degrades to rules-only quickly
 * instead of making every customer wait.
 *
 * The API key is sent in the `x-goog-api-key` header only (never in a URL or a log line).
 */
export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';
  readonly model: string;

  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly maxRetryWaitMs: number;
  private readonly breakerThreshold: number;
  private readonly breakerCooldownMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  /** Current documented shape is `generationConfig.responseFormat`; older API revisions use `responseMimeType`. */
  private mode: 'responseFormat' | 'legacy' = 'responseFormat';
  private failures = 0;
  private openUntil = 0;

  constructor(private readonly opts: GeminiOptions) {
    this.model = opts.model;
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE).replace(/\/+$/, '');
    this.timeoutMs = opts.timeoutMs ?? 20_000;
    this.maxRetries = opts.maxRetries ?? 2;
    this.maxRetryWaitMs = opts.maxRetryWaitMs ?? 8_000;
    this.breakerThreshold = opts.breakerThreshold ?? 3;
    this.breakerCooldownMs = opts.breakerCooldownMs ?? 30_000;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  status() {
    return { circuitOpen: Date.now() < this.openUntil };
  }

  async generateJson(req: LlmJsonRequest): Promise<LlmJsonResult> {
    if (Date.now() < this.openUntil) {
      throw new LlmError('circuit_open', 'LLM temporarily bypassed after repeated failures');
    }
    try {
      const result = await this.callWithRetries(req);
      this.failures = 0;
      return result;
    } catch (e) {
      // Only infrastructure problems trip the breaker; per-message problems (blocked / bad_output) do not.
      if (e instanceof LlmError && (['rate_limit', 'timeout', 'network'].includes(e.kind) || (e.kind === 'http' && (e.status ?? 0) >= 500))) {
        if (++this.failures >= this.breakerThreshold) {
          this.openUntil = Date.now() + this.breakerCooldownMs;
          this.failures = 0;
        }
      }
      throw e;
    }
  }

  private async callWithRetries(req: LlmJsonRequest): Promise<LlmJsonResult> {
    const started = Date.now();
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    let attempts = 0;
    let switchedMode = false;

    for (;;) {
      attempts++;
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.opts.apiKey },
          body: JSON.stringify(this.buildBody(req)),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err: any) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          throw new LlmError('timeout', `LLM call timed out after ${this.timeoutMs}ms`);
        }
        if (attempts <= this.maxRetries) {
          await this.sleep(this.backoff(attempts));
          continue;
        }
        throw new LlmError('network', `LLM network error: ${err?.cause?.code ?? err?.message ?? 'unknown'}`);
      }

      if (res.ok) {
        let data: any;
        try {
          data = await res.json();
        } catch {
          throw new LlmError('bad_output', 'LLM returned a non-JSON HTTP body');
        }
        return this.parse(data, started, attempts);
      }

      const errBody = await res.text().catch(() => '');

      // API revision mismatch on the structured-output field: retry once with the other shape and remember it.
      if (res.status === 400 && !switchedMode && this.mode === 'responseFormat' && /responseFormat|response_format|unknown name|invalid json payload/i.test(errBody)) {
        this.mode = 'legacy';
        switchedMode = true;
        attempts--;
        continue;
      }

      if (res.status === 429 || res.status >= 500) {
        const wait = this.retryDelayMs(res, errBody) ?? this.backoff(attempts);
        if (attempts <= this.maxRetries && wait <= this.maxRetryWaitMs) {
          await this.sleep(wait);
          continue;
        }
        throw new LlmError(res.status === 429 ? 'rate_limit' : 'http', `Gemini ${res.status}: ${this.errorMessage(errBody)}`, res.status);
      }
      throw new LlmError('http', `Gemini ${res.status}: ${this.errorMessage(errBody)}`, res.status);
    }
  }

  private buildBody(req: LlmJsonRequest) {
    const generationConfig: Record<string, unknown> = {
      temperature: req.temperature ?? 0,
      maxOutputTokens: req.maxOutputTokens ?? 2048, // generous: thinking tokens count against this on 3.x models
    };
    if (this.mode === 'responseFormat') {
      generationConfig.responseFormat = { text: { mimeType: 'application/json', schema: req.schema } };
    } else {
      generationConfig.responseMimeType = 'application/json';
      generationConfig.responseSchema = req.schema;
    }
    if (this.opts.thinkingLevel) generationConfig.thinkingConfig = { thinkingLevel: this.opts.thinkingLevel };
    return {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts: [{ text: req.user }] }],
      generationConfig,
    };
  }

  private parse(data: any, started: number, attempts: number): LlmJsonResult {
    if (data?.promptFeedback?.blockReason) {
      throw new LlmError('blocked', `Prompt blocked by provider: ${data.promptFeedback.blockReason}`);
    }
    const cand = data?.candidates?.[0];
    if (!cand) throw new LlmError('bad_output', 'LLM returned no candidates');
    if (BLOCKED_FINISH.has(cand.finishReason)) throw new LlmError('blocked', `Response blocked: ${cand.finishReason}`);
    if (cand.finishReason === 'MAX_TOKENS') throw new LlmError('bad_output', 'LLM output was truncated (MAX_TOKENS)');

    const text = (cand.content?.parts ?? [])
      .filter((p: any) => typeof p?.text === 'string' && !p.thought)
      .map((p: any) => p.text)
      .join('')
      .trim();
    if (!text) throw new LlmError('bad_output', 'LLM returned empty text');

    const u = data.usageMetadata;
    return {
      json: parseJsonLoose(text),
      model: this.model,
      latencyMs: Date.now() - started,
      attempts,
      usage: u ? { input: u.promptTokenCount, output: u.candidatesTokenCount, thoughts: u.thoughtsTokenCount } : undefined,
    };
  }

  private backoff(attempt: number) {
    return Math.min(500 * 2 ** (attempt - 1), 4000) + Math.floor(Math.random() * 200);
  }

  /** Honors Retry-After and Google's RetryInfo ("retryDelay": "34s"). */
  private retryDelayMs(res: Response, body: string): number | undefined {
    const h = Number(res.headers.get('retry-after'));
    if (Number.isFinite(h) && h > 0) return h * 1000;
    try {
      const details = JSON.parse(body)?.error?.details ?? [];
      for (const d of details) {
        const m = /^(\d+(?:\.\d+)?)s$/.exec(d?.retryDelay ?? '');
        if (m) return Math.ceil(parseFloat(m[1]) * 1000);
      }
    } catch {
      /* not JSON */
    }
    return undefined;
  }

  private errorMessage(body: string): string {
    try {
      return String(JSON.parse(body)?.error?.message ?? body).slice(0, 200);
    } catch {
      return body.slice(0, 200);
    }
  }
}

/** Accepts plain JSON, ```json fenced JSON, or JSON embedded in stray prose. */
export function parseJsonLoose(text: string): unknown {
  const stripped = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const s = stripped.indexOf('{');
    const e = stripped.lastIndexOf('}');
    if (s >= 0 && e > s) {
      try {
        return JSON.parse(stripped.slice(s, e + 1));
      } catch {
        /* fall through */
      }
    }
    throw new LlmError('bad_output', 'LLM output was not valid JSON');
  }
}
