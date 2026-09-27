import { Injectable } from '@nestjs/common';
import { PolicyOrder, PolicyResult } from '../policy/policy.types';

export interface ComposeInput {
  customerName: string;
  requestId: string;
  order: PolicyOrder;
  result: PolicyResult;
}

export const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Deterministic customer-facing wording. It is the ONLY wording used for escalations and
 * suspicious requests, and the fallback whenever the LLM is unavailable or its output fails
 * validation. Never reveals internal thresholds or fraud checks.
 */
@Injectable()
export class ReplyComposer {
  compose({ customerName, requestId, order, result }: ComposeInput): string {
    const first = customerName.split(' ')[0];
    const nameOf = (sku: string) => order.items.find((i) => i.sku === sku)?.name ?? sku;

    if (result.decision === 'approved') {
      const items = result.eligibleSkus.map(nameOf).join(', ');
      let msg = `Hi ${first}, good news: we've approved a refund of ${usd(result.refundAmount)} for ${items} (order ${order.orderId}). It will go back to your original payment method within 5-7 business days.`;
      const skipped = this.excludedItems(result, order);
      if (skipped.length) msg += ` Please note the following item(s) in this order are not eligible: ${skipped.map((s) => `${s.name} (${s.why})`).join(', ')}.`;
      return `${msg} Reference: ${requestId}.`;
    }

    if (result.decision === 'escalated') {
      return `Hi ${first}, thanks for reaching out. Your request for order ${order.orderId} needs a quick review by a member of our support team, so I've passed it on to them. You'll hear back within 1 business day. Your reference is ${requestId}.`;
    }

    return `Hi ${first}, I'm sorry, but I'm unable to approve a refund for order ${order.orderId}: ${this.denialReason(result, order)}. Reference: ${requestId}.`;
  }

  composeResolution(decision: 'approved' | 'denied', amount: number, orderId: string, requestId: string, note: string): string {
    return decision === 'approved'
      ? `Update on ${requestId}: after review, our team has approved a refund of ${usd(amount)} for order ${orderId}. It will reach your original payment method within 5-7 business days.`
      : `Update on ${requestId}: after review, our team was unable to approve a refund for order ${orderId}. ${note}`;
  }

  /** Plain-language, customer-safe reason for a denial (also handed to the LLM as its only "why"). */
  denialReason(result: PolicyResult, order: PolicyOrder): string {
    const has = (c: string) => result.reasonCodes.includes(c);
    const nameOf = (sku: string) => order.items.find((i) => i.sku === sku)?.name ?? sku;
    if (has('WINDOW_EXPIRED')) return `the return window for this type of request (${result.facts.windowDays} days from delivery) has passed. Your order was delivered ${result.facts.daysSinceDelivery} days ago`;
    if (has('FINAL_SALE')) return `${result.ineligible.filter((i) => i.code === 'FINAL_SALE').map((i) => nameOf(i.sku)).join(', ')} was purchased as a final sale item, and final sale items can't be refunded`;
    if (has('DIGITAL_NON_REFUNDABLE')) return `digital products such as licenses can't be refunded once they've been delivered`;
    if (has('ALREADY_REFUNDED')) return `our records show this order has already been refunded`;
    if (has('NOT_DELIVERED')) return `this order hasn't been delivered yet${result.facts.estimatedDelivery ? ` (estimated delivery: ${result.facts.estimatedDelivery})` : ''}. If there's a problem once it arrives, just get back in touch`;
    if (has('ORDER_CANCELLED')) return `this order was cancelled`;
    return `this request isn't eligible under our refund policy`;
  }

  /** Items in an approved (partial) refund that were left out, with a customer-safe reason. */
  excludedItems(result: PolicyResult, order: PolicyOrder): { name: string; why: string }[] {
    const why: Record<string, string> = { FINAL_SALE: 'final sale', DIGITAL_NON_REFUNDABLE: 'digital product', ALREADY_REFUNDED: 'already refunded' };
    return result.ineligible.map((i) => ({
      name: order.items.find((it) => it.sku === i.sku)?.name ?? i.sku,
      why: why[i.code] ?? 'not eligible',
    }));
  }
}
