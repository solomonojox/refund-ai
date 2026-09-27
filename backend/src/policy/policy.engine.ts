import { POLICY } from './policy.config';
import {
  ClaimReason,
  Decision,
  PolicyInput,
  PolicyOrderItem,
  PolicyResult,
  RuleCheck,
} from './policy.types';

const DAY = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const DEFECT_REASONS: ClaimReason[] = ['damaged', 'defective', 'wrong_item', 'not_as_described'];

/**
 * Deterministic refund policy engine. Pure function: no I/O, no LLM.
 * This is the ONLY component that decides Approved / Denied / Escalated.
 *
 * Decision priority (first match wins):
 *   1. order ownership / item reference tampering  -> escalate
 *   2. suspicious request (injection, manipulation) -> escalate
 *   3. cancelled / already refunded                 -> deny
 *   4. not delivered (deny, or escalate if overdue)
 *   5. no eligible items (final sale, digital)      -> deny
 *   6. outside return window                        -> deny
 *   7. high value / frequent refunds / chargebacks  -> escalate
 *   8. otherwise                                    -> approve (partial if some items excluded)
 */
export function evaluateRefund(input: PolicyInput): PolicyResult {
  const { customer, order, claim, now } = input;
  const trace: RuleCheck[] = [];
  const codes: string[] = [];
  const facts: PolicyResult['facts'] = {};
  const add = (rule: string, result: RuleCheck['result'], detail: string) =>
    trace.push({ rule, result, detail });

  let eligible: PolicyOrderItem[] = [];
  let ineligible: { sku: string; code: string }[] = [];

  const finish = (decision: Decision, refundAmount: number): PolicyResult => ({
    decision,
    refundAmount: round2(refundAmount),
    eligibleSkus: eligible.map((i) => i.sku),
    ineligible,
    reasonCodes: [...new Set(codes)],
    trace,
    facts,
    policyVersion: POLICY.version,
  });

  // 1a. Ownership: the order must belong to the requesting customer.
  if (order.customerId !== customer.customerId) {
    add('ORDER_OWNERSHIP', 'escalate', `Order ${order.orderId} does not belong to ${customer.customerId}.`);
    codes.push('ORDER_OWNERSHIP_MISMATCH');
    return finish('escalated', 0);
  }
  add('ORDER_OWNERSHIP', 'pass', 'Order belongs to the requesting customer.');

  // 1b. Item references must exist on the order.
  const claimedSkus = claim.itemSkus?.length ? [...new Set(claim.itemSkus)] : order.items.map((i) => i.sku);
  const unknown = claimedSkus.filter((s) => !order.items.some((i) => i.sku === s));
  if (unknown.length) {
    add('ITEM_REFERENCE', 'escalate', `SKUs not on order ${order.orderId}: ${unknown.join(', ')}.`);
    codes.push('INVALID_ITEM_REFERENCE');
    return finish('escalated', 0);
  }
  add('ITEM_REFERENCE', 'pass', `Claiming ${claimedSkus.length} item(s): ${claimedSkus.join(', ')}.`);

  // Per-item eligibility (computed up front so escalations can carry a suggested amount).
  for (const item of order.items.filter((i) => claimedSkus.includes(i.sku))) {
    if (item.refunded) ineligible.push({ sku: item.sku, code: 'ALREADY_REFUNDED' });
    else if (item.finalSale) ineligible.push({ sku: item.sku, code: 'FINAL_SALE' });
    else if (item.type === 'digital') ineligible.push({ sku: item.sku, code: 'DIGITAL_NON_REFUNDABLE' });
    else eligible.push(item);
  }
  const amount = round2(eligible.reduce((s, i) => s + i.unitPrice * i.quantity, 0));
  facts.claimedItems = claimedSkus.length;
  facts.eligibleAmount = amount;

  // 2. Suspicious / manipulative requests always go to a human.
  if (claim.suspicious) {
    add('SUSPICIOUS_REQUEST', 'escalate', `Request flagged: ${claim.suspicionFlags.join(', ') || 'unspecified'}.`);
    codes.push('SUSPICIOUS_REQUEST');
    return finish('escalated', amount);
  }
  add('SUSPICIOUS_REQUEST', 'pass', 'No manipulation signals detected.');

  // 3. Order state.
  if (order.status === 'cancelled') {
    add('ORDER_STATE', 'fail', 'Order was cancelled.');
    codes.push('ORDER_CANCELLED');
    eligible = [];
    return finish('denied', 0);
  }
  if (order.status === 'refunded') {
    add('ORDER_STATE', 'fail', 'Order is already fully refunded.');
    codes.push('ALREADY_REFUNDED');
    eligible = [];
    return finish('denied', 0);
  }

  // 4. Delivery.
  if (!order.deliveredAt || order.status === 'processing' || order.status === 'shipped') {
    const est = order.estimatedDelivery;
    const overdueDays = est ? Math.floor((now.getTime() - est.getTime()) / DAY) : 0;
    facts.overdueDays = Math.max(overdueDays, 0);
    if (est) facts.estimatedDelivery = est.toISOString().slice(0, 10);
    if (overdueDays > POLICY.overdueDeliveryEscalationDays) {
      add('DELIVERY', 'escalate', `Undelivered and ${overdueDays} days past the estimated date (limit ${POLICY.overdueDeliveryEscalationDays}).`);
      codes.push('OVERDUE_DELIVERY');
      return finish('escalated', amount);
    }
    add('DELIVERY', 'fail', 'Order has not been delivered yet.');
    codes.push('NOT_DELIVERED');
    eligible = [];
    return finish('denied', 0);
  }
  add('DELIVERY', 'pass', `Delivered on ${order.deliveredAt.toISOString().slice(0, 10)}.`);

  // 5. Item eligibility.
  if (!eligible.length) {
    add('ITEM_ELIGIBILITY', 'fail', `No refundable items: ${ineligible.map((i) => `${i.sku}=${i.code}`).join(', ')}.`);
    ineligible.forEach((i) => codes.push(i.code));
    return finish('denied', 0);
  }
  add(
    'ITEM_ELIGIBILITY',
    ineligible.length ? 'info' : 'pass',
    ineligible.length
      ? `Eligible: ${eligible.map((i) => i.sku).join(', ')}. Excluded: ${ineligible.map((i) => `${i.sku}=${i.code}`).join(', ')}.`
      : `All claimed items are refundable (${eligible.map((i) => i.sku).join(', ')}).`,
  );

  // 6. Return window (counted from delivery; depends on customer tier and claim reason).
  const kind = DEFECT_REASONS.includes(claim.reason) ? 'defect' : 'changeOfMind';
  if (claim.reason === 'other') {
    add('CLAIM_REASON', 'info', 'Reason not clearly stated; the stricter change-of-mind window is applied.');
  }
  const windowDays = POLICY.windows[customer.tier][kind];
  const daysSinceDelivery = Math.floor((now.getTime() - order.deliveredAt.getTime()) / DAY);
  facts.daysSinceDelivery = daysSinceDelivery;
  facts.windowDays = windowDays;
  facts.windowType = kind;
  if (daysSinceDelivery > windowDays) {
    add('RETURN_WINDOW', 'fail', `${daysSinceDelivery} days since delivery exceeds the ${windowDays}-day ${kind} window (${customer.tier}).`);
    codes.push('WINDOW_EXPIRED');
    eligible = [];
    return finish('denied', 0);
  }
  add('RETURN_WINDOW', 'pass', `${daysSinceDelivery} days since delivery is within the ${windowDays}-day ${kind} window (${customer.tier}).`);

  // 7. Human-review triggers.
  const lookback = now.getTime() - POLICY.frequentRefunds.lookbackDays * DAY;
  const recentCount =
    customer.priorRefunds.filter((r) => r.date.getTime() >= lookback).length + input.recentApprovedRefundCount;
  facts.refundsLast90Days = recentCount;
  const triggers: string[] = [];
  if (amount > POLICY.humanReviewThreshold) {
    triggers.push('HIGH_VALUE_REFUND');
    add('HUMAN_REVIEW_AMOUNT', 'escalate', `Refund of $${amount.toFixed(2)} exceeds the $${POLICY.humanReviewThreshold} auto-approval limit.`);
  }
  if (recentCount >= POLICY.frequentRefunds.count) {
    triggers.push('FREQUENT_REFUNDS');
    add('HUMAN_REVIEW_FREQUENCY', 'escalate', `${recentCount} refunds in the last ${POLICY.frequentRefunds.lookbackDays} days (threshold ${POLICY.frequentRefunds.count}).`);
  }
  if (customer.chargebackHistory) {
    triggers.push('CHARGEBACK_HISTORY');
    add('HUMAN_REVIEW_CHARGEBACK', 'escalate', 'Customer has a chargeback history.');
  }
  if (triggers.length) {
    codes.push(...triggers);
    return finish('escalated', amount);
  }
  add('HUMAN_REVIEW', 'pass', 'No human-review triggers.');

  // 8. Approve.
  codes.push(kind === 'defect' ? 'APPROVED_DEFECT_CLAIM' : 'APPROVED_CHANGE_OF_MIND');
  if (ineligible.length) codes.push('PARTIAL_REFUND');
  return finish('approved', amount);
}
