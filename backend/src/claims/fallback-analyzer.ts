import { Inject, Injectable, Logger } from '@nestjs/common';
import { LLM_CLIENT, LlmError, LlmProvider } from '../llm/llm.types';
import { AnalyzeContext, ClaimAnalysis, ClaimAnalyzer } from './claim-analyzer';
import { LlmAnalyzer } from './llm-analyzer';
import { RuleBasedAnalyzer } from './rule-based-analyzer';

/**
 * The analyzer the pipeline actually uses:
 *   guard already flagged the message -> keyword rules only (no reason to send attack text to a model)
 *   no API key                        -> keyword rules (rules-only mode)
 *   LLM available                     -> LLM classification
 *   LLM fails for ANY reason          -> keyword rules, with the failure recorded for the audit log
 * A refund request is therefore never lost or blocked because the AI provider is down.
 */
@Injectable()
export class FallbackAnalyzer implements ClaimAnalyzer {
  private readonly log = new Logger(FallbackAnalyzer.name);

  constructor(
    @Inject(LLM_CLIENT) private readonly llm: LlmProvider | null,
    private readonly llmAnalyzer: LlmAnalyzer,
    private readonly rules: RuleBasedAnalyzer,
  ) {}

  async analyze(ctx: AnalyzeContext): Promise<ClaimAnalysis> {
    if (ctx.guardFlags.length > 0) {
      const r = await this.rules.analyze(ctx);
      return { ...r, meta: { ...r.meta, skipped: 'message guard flagged the request; not sent to the LLM' } };
    }
    if (!this.llm) return this.rules.analyze(ctx);

    try {
      return await this.llmAnalyzer.analyze(ctx);
    } catch (e) {
      const reason = e instanceof LlmError ? `${e.kind}: ${e.message}` : `unexpected: ${(e as Error)?.message}`;
      this.log.warn(`LLM classification failed, using rules fallback (${reason})`);
      const r = await this.rules.analyze(ctx);
      return { ...r, meta: { ...r.meta, fallbackReason: reason.slice(0, 200) } };
    }
  }
}
