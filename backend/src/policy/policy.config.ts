/** Numeric policy values. Mirror of refund-policy.md, used by the deterministic policy engine. */
export const POLICY = {
  version: '1.0',
  windows: {
    // days from delivery
    standard: { defect: 30, changeOfMind: 14 },
    vip: { defect: 60, changeOfMind: 30 },
  },
  humanReviewThreshold: 500, // USD; refunds strictly above this need a human
  frequentRefunds: { count: 3, lookbackDays: 90 },
  overdueDeliveryEscalationDays: 14,
} as const;
