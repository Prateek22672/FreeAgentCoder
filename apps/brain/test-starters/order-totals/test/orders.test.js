import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateOrder } from '../src/orders.js';

test('a member gets 10% off', () => {
  const order = calculateOrder({ customer: 'member', lines: [{ price: 100, quantity: 1 }] });
  assert.equal(order.discount, 10);
  assert.equal(order.delivery, 0);
});

test('a small order from a guest pays for delivery', () => {
  const order = calculateOrder({ customer: 'guest', lines: [{ price: 10, quantity: 2 }] });
  assert.equal(order.discount, 0);
  assert.equal(order.delivery, 6.5);
});
