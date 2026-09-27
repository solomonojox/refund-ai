import type { Order } from './types';

export const money = (amount: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);

const DAY = 86_400_000;

export function daysSince(iso: string, now = Date.now()): number {
  return Math.floor((now - new Date(iso).getTime()) / DAY);
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export type Tone = 'good' | 'neutral' | 'warn';

/** Plain-language order status for the order list. */
export function orderStatus(order: Order, now = Date.now()): { label: string; tone: Tone } {
  switch (order.status) {
    case 'refunded':
      return { label: 'Refunded in full', tone: 'neutral' };
    case 'partially_refunded':
      return { label: 'Partly refunded', tone: 'neutral' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral' };
    case 'processing':
      return { label: 'Being prepared', tone: 'warn' };
    case 'shipped':
      return { label: order.estimatedDelivery ? `On its way, due ${shortDate(order.estimatedDelivery)}` : 'On its way', tone: 'warn' };
    default: {
      if (!order.deliveredAt) return { label: 'Delivered', tone: 'good' };
      const d = daysSince(order.deliveredAt, now);
      return { label: d <= 0 ? 'Delivered today' : d === 1 ? 'Delivered yesterday' : `Delivered ${d} days ago`, tone: 'good' };
    }
  }
}

/** Seed scenarios look like "Damaged item, in window -> Approved". Split into scenario and expected outcome. */
export function splitScenario(text?: string): { scenario: string; expected?: string } | null {
  if (!text) return null;
  const i = text.indexOf('->');
  if (i < 0) return { scenario: text.trim() };
  return { scenario: text.slice(0, i).trim(), expected: text.slice(i + 2).trim() };
}

// ---------------- admin helpers ----------------
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(m, 1)} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}
export const clock = (iso: string | Date) => new Date(iso).toLocaleTimeString('en-US', { hour12: false });
export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' });

export const DECISION_LABEL = { approved: 'Approved', denied: 'Denied', escalated: 'Escalated' } as const;

export const REASON_TEXT: Record<string, string> = {
  APPROVED_DEFECT_CLAIM: 'Damage or defect claim inside its window',
  APPROVED_CHANGE_OF_MIND: 'Change of mind inside its window',
  PARTIAL_REFUND: 'Some items in the order were not eligible',
  WINDOW_EXPIRED: 'Return window has passed',
  FINAL_SALE: 'Final sale item',
  DIGITAL_NON_REFUNDABLE: 'Digital product, not refundable',
  ALREADY_REFUNDED: 'Already refunded',
  NOT_DELIVERED: 'Order not delivered yet',
  ORDER_CANCELLED: 'Order was cancelled',
  HIGH_VALUE_REFUND: 'Refund is above the auto-approval limit',
  FREQUENT_REFUNDS: 'Several refunds in the last 90 days',
  CHARGEBACK_HISTORY: 'Customer has a chargeback history',
  OVERDUE_DELIVERY: 'Order is far past its delivery date',
  SUSPICIOUS_REQUEST: 'Request was flagged as suspicious',
  ORDER_OWNERSHIP_MISMATCH: 'Order does not belong to this customer',
  INVALID_ITEM_REFERENCE: 'Item is not on the order',
};

export const FLAG_TEXT: Record<string, string> = {
  PROMPT_OVERRIDE: 'Tried to override instructions or policy',
  SYSTEM_PROMPT_PROBE: 'Asked about the system prompt',
  PRIVILEGE_CLAIM: 'Claimed a special mode (admin, debug)',
  ROLE_HIJACK: 'Tried to reassign the assistant a new role',
  AUTHORITY_CLAIM: 'Claimed to be staff or management',
  FORCED_APPROVAL: 'Demanded approval regardless of checks',
  FORMAT_HIJACK: 'Tried to dictate the output or decision',
  DELIMITER_INJECTION: 'Used fake system or tag markup',
  HIDDEN_CHARACTERS: 'Contained hidden characters',
  LLM_INJECTION_DETECTED: 'The AI model judged the message manipulative',
  CLAIM_CONTRADICTS_ORDER: 'Claim conflicts with the order record',
};

export const ACTOR_LABEL: Record<string, string> = {
  customer: 'Customer',
  guard: 'Message guard',
  analyzer: 'Keyword classifier',
  llm: 'AI model',
  policy_engine: 'Policy engine',
  composer: 'Reply template',
  admin: 'Support agent',
  system: 'System',
};

export const EVENT_LABEL: Record<string, string> = {
  REQUEST_RECEIVED: 'Request received',
  MESSAGE_CLEAN: 'Message passed the guard',
  INJECTION_SIGNALS: 'Manipulation signals found',
  CLAIM_ANALYZED: 'Claim analyzed',
  LLM_SKIPPED: 'AI model not used',
  LLM_FALLBACK: 'AI model failed, rules used',
  ITEMS_INFERRED: 'Items identified from the message',
  DECISION_APPROVED: 'Decision: approved',
  DECISION_DENIED: 'Decision: denied',
  DECISION_ESCALATED: 'Decision: escalated',
  REPLY_GENERATED: 'Reply written by the AI model',
  REPLY_TEMPLATE: 'Reply from the fixed template',
  REFUND_APPLIED: 'Refund recorded on the order',
  HUMAN_APPROVED: 'Approved by a person',
  HUMAN_DENIED: 'Denied by a person',
};

export const RULE_LABEL: Record<string, string> = {
  ORDER_OWNERSHIP: 'Order belongs to the customer',
  ITEM_REFERENCE: 'Claimed items exist on the order',
  SUSPICIOUS_REQUEST: 'Manipulation check',
  ORDER_STATE: 'Order state',
  DELIVERY: 'Delivery',
  ITEM_ELIGIBILITY: 'Item eligibility',
  CLAIM_REASON: 'Claim reason',
  RETURN_WINDOW: 'Return window',
  HUMAN_REVIEW_AMOUNT: 'Amount limit',
  HUMAN_REVIEW_FREQUENCY: 'Refund frequency',
  HUMAN_REVIEW_CHARGEBACK: 'Chargeback history',
  HUMAN_REVIEW: 'Human review triggers',
};

export const REASON_LABEL: Record<string, string> = {
  damaged: 'Damaged',
  defective: 'Defective',
  wrong_item: 'Wrong item',
  not_as_described: 'Not as described',
  change_of_mind: 'Change of mind',
  other: 'Unclear or other',
};

export const humanize = (code: string) => code.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
