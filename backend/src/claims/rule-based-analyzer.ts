import { Injectable } from '@nestjs/common';
import { ClaimReason } from '../policy/policy.types';
import { AnalyzeContext, ClaimAnalysis, ClaimAnalyzer } from './claim-analyzer';

const REASON_RULES: { reason: ClaimReason; re: RegExp }[] = [
  { reason: 'wrong_item', re: /\b(wrong|incorrect|different)\s+(item|product|size|colou?r|model|one)\b|not what i (ordered|asked)|received (a |an )?(different|wrong)|sent me (a |the )?wrong/i },
  { reason: 'damaged', re: /\b(damag\w*|broken|broke|crack\w*|shatter\w*|dent\w*|smash\w*|torn|crush\w*|scratch\w*|arrived in pieces)\b/i },
  { reason: 'defective', re: /\b(defective|faulty|malfunction\w*|dead on arrival)\b|(does\s?n'?t|does not|won'?t|will not|not|stopped)\s+(work\w*|turn on|charge|start|power)/i },
  { reason: 'not_as_described', re: /not as (described|advertised|pictured)|misleading|does\s?n'?t match the (description|photos?|pictures?)/i },
  { reason: 'change_of_mind', re: /chang\w+\s+(of\s+|my\s+)?mind|\b(don'?t|do not|no longer)\s+(want|need|like)|does\s?n'?t fit|too (big|small|large|tight|loose)|not for me|by mistake|prefer|no longer (want|need)/i },
];

/**
 * Keyword fallback used when no LLM key is configured, or when the LLM call fails.
 * Coarse on purpose: the deterministic policy engine still makes the actual decision.
 */
@Injectable()
export class RuleBasedAnalyzer implements ClaimAnalyzer {
  async analyze(ctx: AnalyzeContext): Promise<ClaimAnalysis> {
    const hit = REASON_RULES.find((r) => r.re.test(ctx.message));
    return {
      reason: hit?.reason ?? 'other',
      confidence: hit ? 0.6 : 0.2,
      suspicious: ctx.guardFlags.length > 0,
      flags: ctx.guardFlags,
      source: 'rules',
      summary: hit ? `Keyword match: ${hit.reason}` : 'No recognisable reason keywords',
      meta: { mode: 'rules-only' },
    };
  }
}
