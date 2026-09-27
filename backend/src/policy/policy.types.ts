export type ClaimReason =
  | 'damaged'
  | 'defective'
  | 'wrong_item'
  | 'not_as_described'
  | 'change_of_mind'
  | 'other';

export type Decision = 'approved' | 'denied' | 'escalated';

export interface PolicyCustomer {
  customerId: string;
  tier: 'standard' | 'vip';
  chargebackHistory: boolean;
  priorRefunds: { orderId: string; amount: number; date: Date }[];
}

export interface PolicyOrderItem {
  sku: string;
  name: string;
  type: 'physical' | 'digital';
  unitPrice: number;
  quantity: number;
  finalSale: boolean;
  refunded?: boolean;
}

export interface PolicyOrder {
  orderId: string;
  customerId: string;
  status: string;
  deliveredAt: Date | null;
  estimatedDelivery: Date | null;
  items: PolicyOrderItem[];
  total: number;
  refundedAmount: number;
}

export interface PolicyClaim {
  reason: ClaimReason;
  /** Subset of the order's SKUs the customer is claiming for. Empty/undefined = whole order. */
  itemSkus?: string[];
  /** Set by the injection guard / analyzers. Suspicious requests always go to a human. */
  suspicious: boolean;
  suspicionFlags: string[];
}

export interface PolicyInput {
  customer: PolicyCustomer;
  order: PolicyOrder;
  claim: PolicyClaim;
  /** Refunds already approved through this system in the lookback window (not in customer.priorRefunds). */
  recentApprovedRefundCount: number;
  now: Date;
}

export interface RuleCheck {
  rule: string;
  result: 'pass' | 'fail' | 'escalate' | 'info';
  detail: string;
}

export interface PolicyResult {
  decision: Decision;
  /** Approved: the amount to refund. Escalated: the suggested amount if a reviewer approves. Denied: 0. */
  refundAmount: number;
  eligibleSkus: string[];
  ineligible: { sku: string; code: string }[];
  reasonCodes: string[];
  trace: RuleCheck[];
  facts: Record<string, string | number | boolean>;
  policyVersion: string;
}
