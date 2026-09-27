/**
 * Output guard for LLM-written customer replies. The model only chooses wording; anything that
 * contradicts the engine's decision, invents money or links, or leaks internals is rejected and
 * the deterministic template is sent instead.
 */
export interface ReplyCheckContext {
  decision: 'approved' | 'denied';
  refundAmount: number;
  requestId: string;
}

const APPROVAL_LANGUAGE = /\bapproved\b|\bwe('ll| will) (refund|process|send)\b|\brefund (is|has been|will be) (on its way|issued|processed|sent|initiated|completed)\b|\bwill be refunded\b|\byou('ll| will) (get|receive) (a |your |the )?(full )?(refund|money back)\b|\bmoney back\b/i;
const DENIAL_LANGUAGE = /\b(unable|not able|cannot|can't|can not|won't be able) to (approve|refund|process|issue)\b|\bdenied\b|\bdecline[ds]?\b|\bnot (be )?approved\b|\bunfortunately.{0,40}(no|not) refund/i;
const INTERNALS = /\b(threshold|fraud|chargeback|suspicious|suspicion|flagged|injection|system prompt|policy engine|risk (score|check|profile)|manual review of your (history|account)|language model|\bAI\b|artificial intelligence|automated (system|decision)|as an ai)\b/i;
const LINKS = /https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/i;
const MARKUP = /```|<\/?[a-z][^>]*>|\*\*|^\s*#{1,6}\s|^\s*[-*]\s/m;

export function validateReply(text: unknown, ctx: ReplyCheckContext): string[] {
  const v: string[] = [];
  if (typeof text !== 'string') return ['NOT_A_STRING'];
  const t = text.trim();
  if (t.length < 20) v.push('TOO_SHORT');
  if (t.length > 700) v.push('TOO_LONG');
  if (!t.includes(ctx.requestId)) v.push('MISSING_REFERENCE');
  if (INTERNALS.test(t)) v.push('LEAKS_INTERNALS');
  if (LINKS.test(t)) v.push('CONTAINS_LINK_OR_EMAIL');
  if (MARKUP.test(t)) v.push('CONTAINS_MARKUP');

  // Every dollar figure must be the refund amount. Nothing else may be quoted.
  const amounts = [...t.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g)].map((m) => parseFloat(m[1].replace(/,/g, '')));
  if (ctx.decision === 'approved') {
    if (!amounts.some((a) => Math.abs(a - ctx.refundAmount) < 0.005)) v.push('MISSING_REFUND_AMOUNT');
    if (DENIAL_LANGUAGE.test(t)) v.push('CONTRADICTS_APPROVAL');
  } else {
    if (APPROVAL_LANGUAGE.test(t)) v.push('CONTRADICTS_DENIAL');
  }
  if (amounts.some((a) => ctx.decision === 'denied' || Math.abs(a - ctx.refundAmount) >= 0.005)) v.push('UNEXPECTED_AMOUNT');
  return v;
}
