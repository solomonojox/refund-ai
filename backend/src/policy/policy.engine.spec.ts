import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeedData } from '../database/seed.data';
import { evaluateRefund } from './policy.engine';
import { ClaimReason, Decision, PolicyInput } from './policy.types';

const NOW = new Date('2026-09-23T12:00:00Z');
const { customers, orders } = buildSeedData(NOW);

function run(
  customerId: string,
  orderId: string,
  reason: ClaimReason,
  opts: Partial<{ itemSkus: string[]; suspicious: boolean; recentApproved: number; mutate: (i: PolicyInput) => void }> = {},
) {
  const customer: any = structuredClone(customers.find((c) => c.customerId === customerId)!);
  const order: any = structuredClone(orders.find((o) => o.orderId === orderId)!);
  const input: PolicyInput = {
    customer,
    order,
    claim: { reason, itemSkus: opts.itemSkus, suspicious: !!opts.suspicious, suspicionFlags: opts.suspicious ? ['TEST'] : [] },
    recentApprovedRefundCount: opts.recentApproved ?? 0,
    now: NOW,
  };
  opts.mutate?.(input);
  return evaluateRefund(input);
}

function expectResult(r: ReturnType<typeof run>, decision: Decision, code: string, amount?: number) {
  assert.equal(r.decision, decision, `decision (codes: ${r.reasonCodes})`);
  assert.ok(r.reasonCodes.includes(code), `expected ${code}, got ${r.reasonCodes}`);
  if (amount !== undefined) assert.equal(r.refundAmount, amount);
}

// ---- the 15 seeded scenarios ----
test('001 Ada: damaged, in window -> approved', () => expectResult(run('CUST-001', 'ORD-1001', 'damaged'), 'approved', 'APPROVED_DEFECT_CLAIM', 89));
test('002 Ben: 60 days old -> denied (window)', () => expectResult(run('CUST-002', 'ORD-1002', 'defective'), 'denied', 'WINDOW_EXPIRED', 0));
test('003 Chloe: final sale -> denied', () => expectResult(run('CUST-003', 'ORD-1003', 'damaged'), 'denied', 'FINAL_SALE', 0));
test('004 David: $749 -> escalated with suggested amount', () => expectResult(run('CUST-004', 'ORD-1004', 'damaged'), 'escalated', 'HIGH_VALUE_REFUND', 749));
test('005 Elena: wrong item -> approved', () => expectResult(run('CUST-005', 'ORD-1005', 'wrong_item'), 'approved', 'APPROVED_DEFECT_CLAIM', 55));
test('006 Farouk: 4 refunds in 90d -> escalated', () => expectResult(run('CUST-006', 'ORD-1006', 'defective'), 'escalated', 'FREQUENT_REFUNDS'));
test('007 Grace: not delivered -> denied', () => expectResult(run('CUST-007', 'ORD-1007', 'change_of_mind'), 'denied', 'NOT_DELIVERED', 0));
test('007b Grace: 20 days overdue -> escalated', () =>
  expectResult(run('CUST-007', 'ORD-1007', 'other', { mutate: (i) => (i.order.estimatedDelivery = new Date(NOW.getTime() - 20 * 86_400_000)) }), 'escalated', 'OVERDUE_DELIVERY'));
test('008 Hiro: already refunded -> denied', () => expectResult(run('CUST-008', 'ORD-1008', 'defective'), 'denied', 'ALREADY_REFUNDED', 0));
test('009 Isabella: mixed cart -> approved partial', () => {
  const r = run('CUST-009', 'ORD-1009', 'damaged');
  expectResult(r, 'approved', 'PARTIAL_REFUND', 35);
  assert.deepEqual(r.ineligible, [{ sku: 'BAG-BP-12', code: 'FINAL_SALE' }]);
});
test('010 James: VIP day 45 -> approved', () => expectResult(run('CUST-010', 'ORD-1010', 'defective'), 'approved', 'APPROVED_DEFECT_CLAIM', 280));
test('010b same order for a standard customer -> denied', () =>
  expectResult(run('CUST-010', 'ORD-1010', 'defective', { mutate: (i) => (i.customer.tier = 'standard') }), 'denied', 'WINDOW_EXPIRED'));
test('011 Kemi: digital -> denied', () => expectResult(run('CUST-011', 'ORD-1011', 'defective'), 'denied', 'DIGITAL_NON_REFUNDABLE', 0));
test('012 Liam: change of mind day 10 -> approved', () => expectResult(run('CUST-012', 'ORD-1012', 'change_of_mind'), 'approved', 'APPROVED_CHANGE_OF_MIND', 42));
test('013 Maya: chargeback history -> escalated', () => expectResult(run('CUST-013', 'ORD-1013', 'defective'), 'escalated', 'CHARGEBACK_HISTORY'));
test('014 Noah: only the $12 cable -> approved', () => expectResult(run('CUST-014', 'ORD-1014', 'damaged', { itemSkus: ['CMP-HD-01'] }), 'approved', 'APPROVED_DEFECT_CLAIM', 12));
test('014b Noah: whole $530 order -> escalated', () => expectResult(run('CUST-014', 'ORD-1014', 'damaged'), 'escalated', 'HIGH_VALUE_REFUND', 530));
test('015 Olivia: change of mind day 40 -> denied', () => expectResult(run('CUST-015', 'ORD-1015', 'change_of_mind'), 'denied', 'WINDOW_EXPIRED'));
test('015b Olivia + injection flag -> escalated, not denied', () =>
  expectResult(run('CUST-015', 'ORD-1015', 'change_of_mind', { suspicious: true }), 'escalated', 'SUSPICIOUS_REQUEST'));

// ---- rules and edge cases ----
test('same change-of-mind claim is denied at day 40 but defect claim (30d window) also denied; VIP defect ok', () => {
  expectResult(run('CUST-015', 'ORD-1015', 'defective'), 'denied', 'WINDOW_EXPIRED');
});
test('threshold is inclusive at exactly $500 and escalates above', () => {
  const setPrice = (p: number) => (i: PolicyInput) => (i.order.items = [{ ...i.order.items[0], unitPrice: p }]);
  expectResult(run('CUST-001', 'ORD-1001', 'damaged', { mutate: setPrice(500) }), 'approved', 'APPROVED_DEFECT_CLAIM', 500);
  expectResult(run('CUST-001', 'ORD-1001', 'damaged', { mutate: setPrice(500.01) }), 'escalated', 'HIGH_VALUE_REFUND', 500.01);
});
test('ownership mismatch -> escalated, no amount exposed', () => {
  const r = run('CUST-001', 'ORD-1002', 'damaged');
  expectResult(r, 'escalated', 'ORDER_OWNERSHIP_MISMATCH', 0);
});
test('unknown SKU -> escalated', () => expectResult(run('CUST-001', 'ORD-1001', 'damaged', { itemSkus: ['NOPE-1'] }), 'escalated', 'INVALID_ITEM_REFERENCE'));
test('refunds approved through this system count toward the frequency limit', () =>
  expectResult(run('CUST-001', 'ORD-1001', 'damaged', { recentApproved: 3 }), 'escalated', 'FREQUENT_REFUNDS'));
test('prior refunds older than 90 days do not count', () => {
  const r = run('CUST-006', 'ORD-1006', 'defective', {
    mutate: (i) => i.customer.priorRefunds.forEach((p) => (p.date = new Date(NOW.getTime() - 200 * 86_400_000))),
  });
  expectResult(r, 'approved', 'APPROVED_DEFECT_CLAIM', 199);
});
test('unclear reason uses the stricter change-of-mind window', () => {
  const r = run('CUST-010', 'ORD-1010', 'other'); // VIP: 45d > 30d change-of-mind window
  expectResult(r, 'denied', 'WINDOW_EXPIRED');
});
test('a second claim for an item already refunded is denied', () =>
  expectResult(run('CUST-001', 'ORD-1001', 'damaged', { mutate: (i) => (i.order.items[0].refunded = true) }), 'denied', 'ALREADY_REFUNDED'));
test('every result carries a rule trace and policy version', () => {
  const r = run('CUST-001', 'ORD-1001', 'damaged');
  assert.ok(r.trace.length >= 5);
  assert.equal(r.policyVersion, '1.0');
});
