// The desk's billing, stock and return rules. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyReturn, applySale, billProblem, changeDue, makeInvoice, makeReturn, nextNumber, returnable, returnProblem, totals } from './billing.js';

const items = [
  { id: 'a', name: 'Bangle pair', price: 1450, stock: 12 },
  { id: 'b', name: 'Stud earrings', price: 450, stock: 2 },
];
const lines = [
  { itemId: 'a', name: 'Bangle pair', price: 1450, qty: 2 },
  { itemId: 'b', name: 'Stud earrings', price: 450, qty: 1 },
];

test('totals: a percentage or fixed discount, then tax on what is left', () => {
  assert.deepEqual(totals(lines, { type: 'percent', value: 10 }, 3), { subtotal: 3350, discount: 335, taxable: 3015, tax: 90.45, total: 3105.45 });
  assert.deepEqual(totals(lines, { type: 'fixed', value: 350 }, 3), { subtotal: 3350, discount: 350, taxable: 3000, tax: 90, total: 3090 });
  assert.equal(totals(lines, { type: 'fixed', value: 99999 }, 3).total, 0);
  assert.equal(totals(lines, { type: 'percent', value: 150 }, 0).total, 0);
  assert.equal(totals([], null, 3).total, 0);
});

test('an edited price and quantity change the line', () => {
  assert.equal(totals([{ itemId: 'a', name: 'x', price: '999.5', qty: '3' }], null, 0).subtotal, 2998.5);
});

test('change, and a bill that cannot be saved', () => {
  assert.equal(changeDue(3105.45, 3200), 94.55);
  assert.equal(billProblem([], items, 'Cash', 0, 0), 'Add at least one item to the bill.');
  assert.match(billProblem([{ ...lines[1], qty: 3 }], items, 'UPI', 0, 1350), /Only 2 of Stud earrings in stock/);
  assert.match(billProblem(lines, items, 'Cash', 100, 3105.45), /less than the total/);
  assert.equal(billProblem(lines, items, 'UPI', '', 3105.45), '');
});

test('a sale takes its items out of stock, and invoices are numbered in turn', () => {
  const after = applySale(items, lines);
  assert.deepEqual(after.map((i) => i.stock), [10, 1]);
  assert.equal(nextNumber([]), 'INV-0001');
  assert.equal(nextNumber([{ number: 'INV-0009' }, { number: 'INV-0002' }]), 'INV-0010');
});

const invoice = makeInvoice({ number: 'INV-0001', lines, discount: { type: 'percent', value: 10 }, taxName: 'GST', taxRate: 3, customer: { name: 'Asha' }, payment: 'Cash', received: 3200, at: '2026-12-15T10:00:00Z' });

test('an invoice keeps its figures and the change given', () => {
  assert.equal(invoice.total, 3105.45);
  assert.equal(invoice.change, 94.55);
  assert.equal(invoice.lines[0].amount, 2900);
});

test('returns: never more than was sold, stock comes back, refunds add up to the total', () => {
  assert.match(returnProblem(invoice, [], [{ itemId: 'b', qty: 2 }]), /Only 1 of Stud earrings can come back/);
  assert.match(returnProblem(invoice, [], [{ itemId: 'a', qty: 0 }]), /at least one item/);
  const first = makeReturn({ id: 'R1', invoice, returns: [], wanted: [{ itemId: 'a', qty: 1 }], method: 'UPI', at: 'now' });
  assert.equal(first.amount, 1344.15);
  assert.match(returnProblem(invoice, [first], [{ itemId: 'a', qty: 2 }]), /Only 1 of Bangle pair can come back: 2 sold, 1 returned already/);
  assert.deepEqual(returnable(invoice, [first]).map((l) => l.left), [1, 1]);
  const rest = makeReturn({ id: 'R2', invoice, returns: [first], wanted: [{ itemId: 'a', qty: 1 }, { itemId: 'b', qty: 1 }], method: 'Cash', at: 'now' });
  assert.equal(Math.round((first.amount + rest.amount) * 100) / 100, invoice.total);
  assert.deepEqual(applyReturn(applySale(items, lines), first.lines).map((i) => i.stock), [11, 1]);
});
