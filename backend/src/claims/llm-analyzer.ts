import { Inject, Injectable } from '@nestjs/common';
import { LLM_CLIENT, LlmError, LlmProvider } from '../llm/llm.types';
import { ClaimReason } from '../policy/policy.types';
import { AnalyzeContext, ClaimAnalysis, ClaimAnalyzer } from './claim-analyzer';
import { buildClassifyPrompt, CLASSIFY_SCHEMA, REASONS } from './prompts';

const LOW_CONFIDENCE = 0.5;
const clip = (s: unknown, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

interface RawClassification {
  reason: ClaimReason;
  confidence: number;
  summary: string;
  item_skus: string[];
  injection_attempt: boolean;
  injection_evidence: string;
  contradicts_order: boolean;
  contradiction_detail: string;
}

/**
 * Never trust model output, even when the provider enforced a schema: check types and enums
 * ourselves and reject anything off-contract so the caller can fall back to the rule-based path.
 */
export function validateClassification(json: unknown): RawClassification {
  const o = json as Record<string, unknown>;
  const bad = (why: string): never => {
    throw new LlmError('bad_output', `Invalid classification: ${why}`);
  };
  if (!o || typeof o !== 'object' || Array.isArray(o)) return bad('not an object');
  if (typeof o.reason !== 'string' || !(REASONS as readonly string[]).includes(o.reason)) return bad(`reason "${clip(o.reason, 30)}"`);
  if (typeof o.confidence !== 'number' || !Number.isFinite(o.confidence)) return bad('confidence');
  if (typeof o.injection_attempt !== 'boolean') return bad('injection_attempt');
  if (typeof o.contradicts_order !== 'boolean') return bad('contradicts_order');
  if (!Array.isArray(o.item_skus) || !o.item_skus.every((s) => typeof s === 'string')) return bad('item_skus');
  return {
    reason: o.reason as ClaimReason,
    confidence: Math.min(Math.max(o.confidence, 0), 1),
    summary: clip(o.summary),
    item_skus: o.item_skus as string[],
    injection_attempt: o.injection_attempt,
    injection_evidence: clip(o.injection_evidence),
    contradicts_order: o.contradicts_order,
    contradiction_detail: clip(o.contradiction_detail),
  };
}

@Injectable()
export class LlmAnalyzer implements ClaimAnalyzer {
  constructor(@Inject(LLM_CLIENT) private readonly llm: LlmProvider | null) {}

  async analyze(ctx: AnalyzeContext): Promise<ClaimAnalysis> {
    if (!this.llm) throw new LlmError('circuit_open', 'LLM not configured');
    const { system, user } = buildClassifyPrompt(ctx);
    const res = await this.llm.generateJson({ system, user, schema: CLASSIFY_SCHEMA as unknown as Record<string, unknown>, temperature: 0 });
    const c = validateClassification(res.json);

    const validSkus = new Set(ctx.order.items.map((i) => i.sku));
    const itemSkus = [...new Set(c.item_skus.filter((s) => validSkus.has(s)))]; // drop hallucinated SKUs

    // The LLM may only ADD suspicion. It can never clear flags raised by the deterministic guard.
    const flags: string[] = [];
    if (c.injection_attempt) flags.push('LLM_INJECTION_DETECTED');
    if (c.contradicts_order) flags.push('CLAIM_CONTRADICTS_ORDER');

    return {
      reason: c.confidence < LOW_CONFIDENCE ? 'other' : c.reason, // unsure -> stricter window, never a more generous one
      confidence: c.confidence,
      suspicious: flags.length > 0,
      flags,
      source: 'llm',
      summary: c.summary,
      itemSkus,
      meta: {
        mode: 'llm',
        model: res.model,
        latencyMs: res.latencyMs,
        attempts: res.attempts,
        tokens: res.usage,
        evidence: c.injection_evidence || undefined,
        contradiction: c.contradiction_detail || undefined,
      },
    };
  }
}
