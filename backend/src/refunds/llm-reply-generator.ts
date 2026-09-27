import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { buildReplyPrompt, REPLY_SCHEMA, ReplyFacts } from '../claims/prompts';
import { LLM_CLIENT, LlmError, LlmProvider } from '../llm/llm.types';
import { PolicyOrder, PolicyResult } from '../policy/policy.types';
import { ComposeInput, ReplyComposer } from './reply-composer';
import { validateReply } from './reply-guard';

export interface GenerateReplyInput extends ComposeInput {
  customerMessage: string;
  suspicious: boolean;
}

export interface GeneratedReply {
  text: string;
  source: 'llm' | 'template';
  /** Why the template was used, or LLM stats when the LLM wrote it. */
  note?: string;
}

@Injectable()
export class LlmReplyGenerator {
  private readonly log = new Logger(LlmReplyGenerator.name);
  private readonly enabled: boolean;

  constructor(
    @Inject(LLM_CLIENT) private readonly llm: LlmProvider | null,
    private readonly composer: ReplyComposer,
    @Optional() cfg?: ConfigService,
  ) {
    this.enabled = (cfg?.get<string>('LLM_REPLY_ENABLED', 'true') ?? 'true') !== 'false';
  }

  async generate(input: GenerateReplyInput): Promise<GeneratedReply> {
    const template = this.composer.compose(input);
    const { result, order, requestId, customerName } = input;

    // Escalations and suspicious requests always use fixed wording: nothing useful for a model to add,
    // and it keeps attacker-controlled text away from a second LLM call.
    if (result.decision === 'escalated') return { text: template, source: 'template', note: 'escalations use fixed wording' };
    if (input.suspicious) return { text: template, source: 'template', note: 'suspicious request: fixed wording' };
    if (!this.llm) return { text: template, source: 'template', note: 'rules-only mode' };
    if (!this.enabled) return { text: template, source: 'template', note: 'LLM replies disabled (LLM_REPLY_ENABLED=false)' };

    try {
      const facts = this.facts(result, order, requestId, customerName);
      const { system, user } = buildReplyPrompt(facts, input.customerMessage);
      const res = await this.llm.generateJson({ system, user, schema: REPLY_SCHEMA as unknown as Record<string, unknown>, temperature: 0.4, maxOutputTokens: 1024 });
      const text = String((res.json as { reply?: unknown })?.reply ?? '').replace(/\s+/g, ' ').trim();
      const violations = validateReply(text, { decision: result.decision, refundAmount: result.refundAmount, requestId });
      if (violations.length) {
        this.log.warn(`LLM reply rejected (${violations.join(', ')}); using template`);
        return { text: template, source: 'template', note: `LLM reply failed validation: ${violations.join(', ')}` };
      }
      return { text, source: 'llm', note: `${res.model}, ${res.latencyMs}ms` };
    } catch (e) {
      const why = e instanceof LlmError ? `${e.kind}: ${e.message}` : `unexpected: ${(e as Error)?.message}`;
      this.log.warn(`LLM reply failed, using template (${why})`);
      return { text: template, source: 'template', note: `LLM unavailable (${why.slice(0, 160)})` };
    }
  }

  private facts(result: PolicyResult, order: PolicyOrder, requestId: string, customerName: string): ReplyFacts {
    const nameOf = (sku: string) => order.items.find((i) => i.sku === sku)?.name ?? sku;
    const base = { orderId: order.orderId, requestId, customerFirstName: customerName.split(' ')[0] };
    if (result.decision === 'approved') {
      return {
        ...base,
        decision: 'approved',
        refundAmountUsd: result.refundAmount,
        refundedItems: result.eligibleSkus.map(nameOf),
        notEligibleItems: this.composer.excludedItems(result, order),
        refundTimeline: '5-7 business days to the original payment method',
      };
    }
    return { ...base, decision: 'denied', denialReason: this.composer.denialReason(result, order) };
  }
}
