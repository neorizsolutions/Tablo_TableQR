import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateUpiUri,
  shouldSuppressUpiQr,
  customerBillHtml,
  receiptHtml,
  resolveBillNumber,
  formatShareDescription,
} from '../src/services/receipt-print.ts';

const baseBill = {
  id: 'bill-101-uuid',
  billNumber: 'BILL-BILL101U',
  restaurantName: 'Spice Garden Kitchen',
  restaurantAddress: '14 MG Road, Bengaluru 560001',
  restaurantContactPhone: '+91 80 4123 4567',
  restaurantContactEmail: 'accounts@spicegarden.in',
  restaurantGstin: '29AABCS1429B1Z5',
  tableNumber: 4,
  groupLabel: '1',
  status: 'Open',
  canSettle: true,
  createdAtUtc: '2026-11-29T13:15:00Z',
  subtotal: 500,
  tax: 25,
  discount: 0,
  packagingCharge: 20,
  leftoverPackingCharge: 10,
  roundOff: 0,
  totalAmount: 555,
  paidAmount: 0,
  remainingAmount: 555,
  orders: [
    {
      id: 'ord-1',
      orderNumber: 12,
      status: 'Served',
      items: [
        { id: 'item-1', name: 'Paneer Butter Masala', quantity: 1, unitPrice: 350 },
        { id: 'item-2', name: 'Garlic Naan', quantity: 2, unitPrice: 75 },
      ],
    },
  ],
  payments: [],
};

test('1. Default unchecked UPI option omits QR and still prints complete restaurant and item details', () => {
  const html = customerBillHtml(baseBill, {
    paperWidth: '80mm',
    payeeName: 'Spice Garden Kitchen',
    payeeVpa: 'spicegarden@okhdfcbank',
    upiReference: 'BILL-101-REF',
  });

  assert.ok(html.includes('CUSTOMER BILL'), 'Contains customer bill header');
  assert.ok(html.includes('Spice Garden Kitchen'), 'Includes restaurant name');
  assert.ok(html.includes('14 MG Road, Bengaluru 560001'), 'Includes restaurant address');
  assert.ok(html.includes('+91 80 4123 4567'), 'Includes phone');
  assert.ok(html.includes('29AABCS1429B1Z5'), 'Includes GSTIN');
  assert.ok(html.includes('BILL-BILL101U'), 'Includes persisted bill number');
  assert.ok(html.includes('29 Nov 2026'), 'Uses persisted bill timestamp rather than current date');
  assert.ok(html.includes('Table 4'), 'Displays table number');
  assert.ok(html.includes('Group 1'), 'Displays dining group separately');
  assert.ok(!html.includes('Table 41'), 'Never concatenates table and numeric dining group');
  assert.ok(html.includes('Rate'), 'Includes item rate column');
  assert.ok(html.includes('350.00'), 'Includes unit rate');
  assert.ok(html.includes('150.00'), 'Includes line total');
  assert.ok(html.includes('Packaging Charges'), 'Includes packaging charge');
  assert.ok(html.includes('Leftover Containers'), 'Includes leftover packing charge');
  assert.ok(!html.includes('<div class="upi-box">'), 'Omits UPI box when includeUpiQr is false');
  assert.ok(!html.includes('<svg'), 'Omits QR SVG when includeUpiQr is false');
  assert.ok(!html.includes('spicegarden@okhdfcbank'), 'Omits UPI ID when includeUpiQr is false');
});

test('2. Checked Include UPI QR renders dynamic payment QR with configured VPA, payee, and remaining balance', () => {
  const partialBill = {
    ...baseBill,
    subtotal: 900,
    tax: 45,
    packagingCharge: 0,
    leftoverPackingCharge: 0,
    totalAmount: 945,
    paidAmount: 178,
    remainingAmount: 767,
    payments: [{ id: 'p-1', method: 'Cash', amount: 178, collectedAtUtc: '2026-11-29T13:20:00Z', actorEmployeeId: 'e-1' }],
  };

  const html = customerBillHtml(partialBill, {
    paperWidth: '80mm',
    includeUpiQr: true,
    payeeName: 'Spice Garden Payee',
    payeeVpa: 'spicegarden@okicici',
    upiReference: 'BILL-767-REF',
  });

  assert.ok(html.includes('Payments Received'), 'Lists recorded payments');
  assert.ok(html.includes('178.00'), 'Lists already received amount');
  assert.ok(html.includes('767.00'), 'Displays remaining balance');
  assert.ok(html.includes('Pay ₹767.00 with UPI'), 'QR encodes ₹767 remaining balance');
  assert.ok(html.includes('am=767.00'), 'UPI URI encodes exact ₹767.00');
  assert.ok(html.includes('Spice Garden Payee'), 'Shows configured payee name');
  assert.ok(html.includes('spicegarden@okicici'), 'Shows configured UPI VPA');
  assert.ok(html.includes('<svg'), 'Renders SVG QR when includeUpiQr is true');
  assert.ok(html.includes('Ref: BILL-767-REF'), 'Shows UPI reference');
});

test('3. Split share bill uses separate share description and excludes cancelled quantities', () => {
  const splitShareBill = {
    ...baseBill,
    id: 'split-share-b',
    billNumber: 'BILL-SPLIT00B',
    shareDescription: 'Share 2 of 2 · 50%',
    totalAmount: 262.5,
    remainingAmount: 262.5,
    subtotal: 250,
    tax: 12.5,
    packagingCharge: 0,
    leftoverPackingCharge: 0,
    orders: [
      {
        id: 'ord-2',
        orderNumber: 15,
        status: 'Served',
        items: [
          { id: 'i-1', name: 'Dosa', quantity: 3, cancelledQuantity: 1, unitPrice: 125 },
          { id: 'i-2', name: 'Cancelled Item', quantity: 1, isCancelled: true, unitPrice: 999 },
        ],
      },
    ],
  };

  const html = customerBillHtml(splitShareBill, {
    paperWidth: 'A4',
    includeUpiQr: true,
    payeeName: 'Spice Garden Kitchen',
    payeeVpa: 'spice@upi',
    upiReference: 'SPLIT-B-REF',
  });

  assert.ok(html.includes('Share 2 of 2'), 'Shows split share description');
  assert.ok(html.includes('262.50'), 'Encodes split share balance');
  assert.ok(html.includes('250.00'), 'Computes line total using non-cancelled qty 2 x 125');
  assert.ok(!html.includes('Cancelled Item'), 'Excludes cancelled items');
  assert.ok(html.includes('size: A4 portrait'), 'Includes A4 @page CSS');
});

test('4. Handles missing optional details and "Not Provided" placeholders gracefully without fake defaults', () => {
  const minimalBill = {
    id: 'min-1234',
    restaurantName: 'City Hotel',
    restaurantAddress: 'Not Provided',
    restaurantContactPhone: 'Not Provided',
    restaurantContactEmail: '',
    restaurantGstin: null,
    tableNumber: 2,
    groupLabel: null,
    status: 'Open',
    canSettle: false,
    createdAtUtc: '2026-11-29T10:00:00Z',
    subtotal: 190,
    tax: 9.5,
    discount: 10,
    packagingCharge: 0,
    leftoverPackingCharge: 0,
    roundOff: 0.5,
    totalAmount: 190,
    paidAmount: 0,
    remainingAmount: 190,
    orders: baseBill.orders,
    payments: [],
  };

  const html = customerBillHtml(minimalBill, { paperWidth: '58mm', includeUpiQr: false });
  assert.ok(html.includes('City Hotel'));
  assert.ok(html.includes('BILL ESTIMATE'));
  assert.ok(!html.includes('Not Provided'), 'Sanitizes Not Provided placeholders');
  assert.ok(!html.includes('Tablo Heritage Restaurant'), 'Does not inject hardcoded fake restaurant name');
  assert.ok(!html.includes('tablo@okhdfcbank'), 'Does not inject hardcoded fake VPA');
  assert.ok(!html.includes('GSTIN:'), 'Omits GSTIN when unconfigured');
  assert.ok(html.includes('Discount'), 'Shows discount when present');
  assert.ok(html.includes('Round-off'), 'Shows round-off when non-zero');
  assert.ok(html.includes('+₹0.50'), 'Formats positive round-off');
  assert.ok(html.includes('size: 58mm auto'), 'Applies 58mm CSS');
});

test('5. Paper sizes 58mm, 80mm, and A4 configure distinct @page and printable widths', () => {
  assert.ok(customerBillHtml(baseBill, { paperWidth: '58mm' }).includes('size: 58mm auto'));
  assert.ok(customerBillHtml(baseBill, { paperWidth: '58mm' }).includes('width: 58mm'));
  assert.ok(customerBillHtml(baseBill, { paperWidth: '80mm' }).includes('size: 80mm auto'));
  assert.ok(customerBillHtml(baseBill, { paperWidth: '80mm' }).includes('width: 80mm'));
  assert.ok(customerBillHtml(baseBill, { paperWidth: 'A4' }).includes('size: A4 portrait'));
  assert.ok(customerBillHtml(baseBill, { paperWidth: 'A4' }).includes('186mm'));
});

test('6. QR suppression rules prevent QR for Settled, Cancelled, Zero-balance, Split Parent, and Marketplace bills', () => {
  assert.equal(shouldSuppressUpiQr({ ...baseBill, status: 'Settled', remainingAmount: 0 }), true);
  assert.equal(shouldSuppressUpiQr({ ...baseBill, status: 'Cancelled' }), true);
  assert.equal(shouldSuppressUpiQr({ ...baseBill, remainingAmount: 0 }), true);
  assert.equal(shouldSuppressUpiQr({ ...baseBill, splitAtUtc: '2026-11-29T12:00:00Z' }), true);
  assert.equal(shouldSuppressUpiQr({ ...baseBill, paymentMethod: 'MarketplaceCollected' }, 'Swiggy'), true);

  const settledHtml = customerBillHtml(
    { ...baseBill, status: 'Settled', remainingAmount: 0, paymentMethod: 'UPI' },
    { includeUpiQr: true, payeeVpa: 'spice@upi' },
  );
  assert.ok(!settledHtml.includes('<div class="upi-box">'));
  assert.ok(settledHtml.includes('PAID IN FULL · SETTLED'));
});

test('7. Legacy receiptHtml keeps settled guard, historical fallback, and isEstimate delegation', () => {
  const settledBill = {
    ...baseBill,
    status: 'Settled',
    settledAtUtc: '2026-11-29T14:00:00Z',
    paymentMethod: 'Cash',
  };

  const receipt = receiptHtml(settledBill);
  assert.ok(receipt.includes('Payment receipt'));
  assert.ok(receipt.includes('Table: 4'));
  assert.ok(receipt.includes('Dining Group: 1'));

  assert.throws(() => receiptHtml({ ...baseBill, status: 'Open' }), /settled/i);

  const estimate = receiptHtml({ ...baseBill, status: 'Open', canSettle: false }, { isEstimate: true });
  assert.ok(estimate.includes('BILL ESTIMATE'));
});

test('8. GUIDs never leak into customer bill, payment receipt, split share description, or fallback bill numbers', () => {
  const rawBillId = 'cf51cde7-1b55-48d4-9685-469328c70790';
  const rawEmployeeId = 'e5049782-0da0-4a89-9ee5-8bbffb0c1b40';

  const fallbackNumber = resolveBillNumber({ id: rawBillId, billNumber: null });
  assert.match(fallbackNumber, /^BILL-\d{6}$/, 'Fallback bill number uses digits only without hex/GUID characters');
  assert.ok(!fallbackNumber.includes('CF51'), 'Does not expose GUID hex prefix');

  assert.equal(
    formatShareDescription(`Amount share 1 of 2 · source receipt ${rawBillId}`),
    'Amount share 1 of 2 · Split bill',
  );

  const settledHtml = receiptHtml({
    ...baseBill,
    id: rawBillId,
    billNumber: 'BILL-0004',
    settledByEmployeeId: rawEmployeeId,
    settledByEmployeeName: 'City Cashier',
    shareDescription: `Amount share 1 of 2 · source receipt ${rawBillId}`,
    status: 'Settled',
    settledAtUtc: '2026-11-29T14:00:00Z',
    paymentMethod: 'UPI',
  });
  assert.ok(settledHtml.includes('Receipt: BILL-0004'));
  assert.ok(settledHtml.includes('Recorded employee: City Cashier'));
  assert.ok(!settledHtml.includes(rawBillId), 'Payment receipt HTML never prints raw bill GUID');
  assert.ok(!settledHtml.includes(rawEmployeeId), 'Payment receipt HTML never prints raw employee GUID');

  const billHtml = customerBillHtml(
    {
      ...baseBill,
      id: rawBillId,
      billNumber: 'BILL-0004',
      shareDescription: `Amount share 1 of 2 · source receipt ${rawBillId}`,
    },
    { includeUpiQr: true, payeeVpa: 'city@upi', upiReference: rawBillId },
  );
  assert.ok(billHtml.includes('Ref: BILL-0004'));
  assert.ok(!billHtml.includes(rawBillId), 'Customer bill HTML never prints raw bill GUID in Ref or share description');
});
