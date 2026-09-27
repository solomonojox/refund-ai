export type Decision = 'approved' | 'denied' | 'escalated';

export interface CustomerSummary {
  customerId: string;
  name: string;
  email: string;
  tier: 'standard' | 'vip';
  demoScenario?: string;
}

export interface OrderItem {
  sku: string;
  name: string;
  type: 'physical' | 'digital';
  unitPrice: number;
  quantity: number;
  finalSale: boolean;
  refunded: boolean;
}

export interface Order {
  orderId: string;
  customerId: string;
  placedAt: string;
  deliveredAt: string | null;
  estimatedDelivery: string | null;
  status: 'processing' | 'shipped' | 'delivered' | 'refunded' | 'partially_refunded' | 'cancelled';
  items: OrderItem[];
  total: number;
  currency: string;
  refundedAmount: number;
}

export interface RefundResult {
  requestId: string;
  decision: Decision;
  refundAmount: number;
  reply: string;
}

export interface Health {
  status: string;
  mongo: string;
  llm: { mode: 'llm' | 'rules-only'; provider?: string; model?: string; circuitOpen?: boolean };
}

export type ChatMessage =
  | { id: string; role: 'assistant'; text: string; result?: RefundResult; orderId?: string }
  | { id: string; role: 'user'; text: string; orderId: string; itemNames: string[] }
  | { id: string; role: 'context'; text: string }
  | { id: string; role: 'error'; text: string };

// ---------------- admin ----------------
export interface AuditEntry {
  at: string;
  actor: 'customer' | 'guard' | 'analyzer' | 'llm' | 'policy_engine' | 'composer' | 'admin' | 'system';
  event: string;
  detail?: string;
}

export interface RuleCheck {
  rule: string;
  result: 'pass' | 'fail' | 'escalate' | 'info';
  detail: string;
}

export interface Analysis {
  reason: string;
  confidence: number;
  suspicious: boolean;
  flags: string[];
  source: 'rules' | 'llm';
  summary?: string;
  itemSkus?: string[];
  meta?: {
    mode?: string;
    model?: string;
    latencyMs?: number;
    attempts?: number;
    tokens?: { input?: number; output?: number; thoughts?: number };
    fallbackReason?: string;
    skipped?: string;
    evidence?: string;
    contradiction?: string;
  };
}

export interface RefundRow {
  requestId: string;
  customerId: string;
  customerName: string;
  orderId: string;
  itemSkus: string[];
  message: string;
  analysis: Analysis;
  decision: Decision;
  initialDecision: Decision;
  status: 'closed' | 'pending_review';
  refundAmount: number;
  eligibleSkus: string[];
  reasonCodes: string[];
  policyVersion: string;
  customerReply: string;
  followUpReply?: string;
  resolution?: { by: string; decision: Decision; note: string; at: string; refundAmount: number };
  createdAt: string;
  updatedAt: string;
}

export interface RefundDetail extends RefundRow {
  audit: AuditEntry[];
  ruleTrace: RuleCheck[];
}

export interface RefundList {
  items: RefundRow[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminStats {
  total: number;
  approved: number;
  denied: number;
  escalated: number;
  pendingReview: number;
  flaggedSuspicious: number;
  totalRefunded: number;
}

export interface Session {
  token: string;
  email: string;
}
