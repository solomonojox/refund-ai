/**
 * Synthetic CRM + order data. Every customer maps to one policy path so the demo
 * and the test matrix are deterministic. All dates are relative to `now`.
 */
type Item = {
  sku: string;
  name: string;
  type?: 'physical' | 'digital';
  unitPrice: number;
  quantity?: number;
  finalSale?: boolean;
  refunded?: boolean;
};

const DAY = 86_400_000;

export function buildSeedData(now: Date) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const ahead = (days: number) => new Date(now.getTime() + days * DAY);

  const item = (i: Item) => ({ type: 'physical' as const, quantity: 1, finalSale: false, refunded: false, ...i });
  const total = (items: ReturnType<typeof item>[]) =>
    Math.round(items.reduce((s, i) => s + i.unitPrice * i.quantity, 0) * 100) / 100;

  const delivered = (
    orderId: string,
    customerId: string,
    deliveredDaysAgo: number,
    items: Item[],
    extra: Record<string, unknown> = {},
  ) => {
    const it = items.map(item);
    return {
      orderId,
      customerId,
      placedAt: ago(deliveredDaysAgo + 4),
      deliveredAt: ago(deliveredDaysAgo),
      estimatedDelivery: ago(deliveredDaysAgo),
      status: 'delivered',
      items: it,
      total: total(it),
      currency: 'USD',
      refundedAmount: 0,
      ...extra,
    };
  };

  const customers = [
    { customerId: 'CUST-001', name: 'Ada Okafor', email: 'ada.okafor@example.com', tier: 'standard', memberSince: ago(400), demoScenario: 'Damaged item, in window -> Approved' },
    { customerId: 'CUST-002', name: 'Ben Carter', email: 'ben.carter@example.com', tier: 'standard', memberSince: ago(700), demoScenario: 'Outside return window -> Denied' },
    { customerId: 'CUST-003', name: 'Chloe Nguyen', email: 'chloe.nguyen@example.com', tier: 'standard', memberSince: ago(200), demoScenario: 'Final sale item -> Denied' },
    { customerId: 'CUST-004', name: 'David Mensah', email: 'david.mensah@example.com', tier: 'standard', memberSince: ago(900), demoScenario: 'Refund over $500 -> Escalated' },
    { customerId: 'CUST-005', name: 'Elena Rossi', email: 'elena.rossi@example.com', tier: 'standard', memberSince: ago(150), demoScenario: 'Wrong item received -> Approved' },
    { customerId: 'CUST-006', name: 'Farouk Bello', email: 'farouk.bello@example.com', tier: 'standard', memberSince: ago(500),
      priorRefunds: [
        { orderId: 'ORD-0871', amount: 60, date: ago(80) },
        { orderId: 'ORD-0902', amount: 45, date: ago(55) },
        { orderId: 'ORD-0935', amount: 120, date: ago(38) },
        { orderId: 'ORD-0967', amount: 75, date: ago(21) },
      ],
      demoScenario: 'Frequent refunder (4 in 90 days) -> Escalated' },
    { customerId: 'CUST-007', name: 'Grace Adeyemi', email: 'grace.adeyemi@example.com', tier: 'standard', memberSince: ago(320), demoScenario: 'Order not delivered yet -> Denied (wait / track)' },
    { customerId: 'CUST-008', name: 'Hiro Tanaka', email: 'hiro.tanaka@example.com', tier: 'standard', memberSince: ago(610), demoScenario: 'Already refunded -> Denied' },
    { customerId: 'CUST-009', name: 'Isabella Martins', email: 'isabella.martins@example.com', tier: 'standard', memberSince: ago(260), demoScenario: 'Mixed cart: final-sale item excluded, rest refundable -> Approved (partial)' },
    { customerId: 'CUST-010', name: "James O'Neil", email: 'james.oneil@example.com', tier: 'vip', memberSince: ago(1400), demoScenario: 'VIP extended window (45 days) -> Approved' },
    { customerId: 'CUST-011', name: 'Kemi Balogun', email: 'kemi.balogun@example.com', tier: 'standard', memberSince: ago(90), demoScenario: 'Digital license -> Denied' },
    { customerId: 'CUST-012', name: 'Liam Walker', email: 'liam.walker@example.com', tier: 'standard', memberSince: ago(430), demoScenario: 'Change of mind within 14 days -> Approved' },
    { customerId: 'CUST-013', name: 'Maya Patel', email: 'maya.patel@example.com', tier: 'standard', memberSince: ago(300), chargebackHistory: true, demoScenario: 'Chargeback history -> Escalated' },
    { customerId: 'CUST-014', name: 'Noah Kim', email: 'noah.kim@example.com', tier: 'standard', memberSince: ago(380), demoScenario: '$530 order but only a $12 item is claimed -> Approved (threshold is per refund, not per order)' },
    { customerId: 'CUST-015', name: 'Olivia Bright', email: 'olivia.bright@example.com', tier: 'standard', memberSince: ago(60), demoScenario: 'Change of mind at 40 days, outside the window (also try an injection attempt in the message) -> Denied, or Escalated if the message is manipulative' },
  ].map((c) => ({ chargebackHistory: false, priorRefunds: [], ...c }));

  const orders = [
    // Ada: clean damaged-item case + an old order to make the picker interesting
    delivered('ORD-1001', 'CUST-001', 5, [{ sku: 'AUD-HP-01', name: 'Wireless Headphones', unitPrice: 89 }],
      { carrierNotes: 'Package box was dented on arrival scan.' }),
    delivered('ORD-1016', 'CUST-001', 70, [{ sku: 'ACC-PC-07', name: 'Phone Case', unitPrice: 19 }]),

    delivered('ORD-1002', 'CUST-002', 60, [{ sku: 'SHO-RN-22', name: 'Running Shoes', unitPrice: 120 }]),
    delivered('ORD-1003', 'CUST-003', 8, [{ sku: 'CLO-SD-05', name: 'Summer Dress (Clearance)', unitPrice: 65, finalSale: true }]),

    delivered('ORD-1004', 'CUST-004', 10, [{ sku: 'CMP-LT-14', name: '14" Laptop', unitPrice: 749 }]),
    delivered('ORD-1017', 'CUST-004', 20, [{ sku: 'CMP-MS-03', name: 'Wireless Mouse', unitPrice: 35 }]),

    delivered('ORD-1005', 'CUST-005', 4, [{ sku: 'KIT-CG-11', name: 'Burr Coffee Grinder', unitPrice: 55 }]),
    delivered('ORD-1006', 'CUST-006', 12, [{ sku: 'WRB-SW-02', name: 'Smartwatch', unitPrice: 199 }]),

    {
      orderId: 'ORD-1007', customerId: 'CUST-007', placedAt: ago(6), deliveredAt: null,
      estimatedDelivery: ahead(2), status: 'shipped',
      items: [item({ sku: 'FUR-SD-30', name: 'Standing Desk', unitPrice: 310 })], total: 310,
      currency: 'USD', refundedAmount: 0, carrierNotes: 'In transit. Last scan: regional hub.',
    },

    delivered('ORD-1008', 'CUST-008', 15, [{ sku: 'CMP-KB-09', name: 'Mechanical Keyboard', unitPrice: 110, refunded: true }],
      { status: 'refunded', refundedAmount: 110 }),

    delivered('ORD-1009', 'CUST-009', 9, [
      { sku: 'FIT-YM-04', name: 'Yoga Mat', unitPrice: 35 },
      { sku: 'BAG-BP-12', name: 'Backpack (Clearance)', unitPrice: 48, finalSale: true },
    ]),

    delivered('ORD-1010', 'CUST-010', 45, [{ sku: 'KIT-EM-01', name: 'Espresso Machine', unitPrice: 280 }]),

    delivered('ORD-1011', 'CUST-011', 3, [{ sku: 'SW-PE-LIC', name: 'Photo Editor Pro (1-year license)', type: 'digital', unitPrice: 79 }]),
    delivered('ORD-1012', 'CUST-012', 10, [{ sku: 'HOM-DL-06', name: 'Desk Lamp', unitPrice: 42 }]),
    delivered('ORD-1013', 'CUST-013', 7, [{ sku: 'AUD-SP-08', name: 'Bluetooth Speaker', unitPrice: 130 }]),

    delivered('ORD-1014', 'CUST-014', 6, [
      { sku: 'CMP-MN-27', name: '27" Monitor', unitPrice: 449 },
      { sku: 'CMP-WC-02', name: 'HD Webcam', unitPrice: 69 },
      { sku: 'CMP-HD-01', name: 'HDMI Cable', unitPrice: 12 },
    ]),

    delivered('ORD-1015', 'CUST-015', 40, [{ sku: 'ACC-WL-03', name: 'Leather Wallet', unitPrice: 75 }]),
  ];

  return { customers, orders };
}
