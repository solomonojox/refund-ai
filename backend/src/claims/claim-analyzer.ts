import { ClaimReason } from '../policy/policy.types';

export interface AnalysisMeta {
  mode?: 'llm' | 'rules-only';
  model?: string;
  latencyMs?: number;
  attempts?: number;
  tokens?: { input?: number; output?: number; thoughts?: number };
  /** Set when the LLM was tried and failed; the rule-based result was used instead. */
  fallbackReason?: string;
  /** Set when the LLM was deliberately not called (e.g. the guard already flagged the message). */
  skipped?: string;
  evidence?: string;
  contradiction?: string;
}

export interface ClaimAnalysis {
  reason: ClaimReason;
  confidence: number; // 0..1
  suspicious: boolean;
  flags: string[];
  source: 'rules' | 'llm';
  /** One-line neutral summary of what the customer says (for the audit log). */
  summary?: string;
  /** SKUs the message clearly refers to (validated against the order). Only used when the customer did not pick items. */
  itemSkus?: string[];
  meta?: AnalysisMeta;
}

export interface OrderFacts {
  orderId: string;
  status: string;
  deliveredAt: Date | null;
  items: { sku: string; name: string; unitPrice: number; quantity: number; type: string }[];
}

export interface AnalyzeContext {
  message: string; // already sanitized by the message guard
  guardFlags: string[];
  order: OrderFacts;
  now: Date;
}

/** Turns a free-text customer message into structured data. It never decides refunds. */
export interface ClaimAnalyzer {
  analyze(ctx: AnalyzeContext): Promise<ClaimAnalysis>;
}

export const CLAIM_ANALYZER = Symbol('CLAIM_ANALYZER');
