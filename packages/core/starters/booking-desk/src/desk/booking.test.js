// The desk's booking rules. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, agenda, bookingProblem, customers, daySummary, timeOf } from './booking.js';

const hours = { open: '09:00', close: '18:00', today: '2026-12-16' };
const one = { id: '1', name: 'Asha', phone: '98765 43210', serviceId: 's', date: '2026-12-16', time: '10:00', minutes: 60, price: 500, status: 'booked' };
const two = { ...one, id: '2', name: 'Ravi', phone: '', time: '09:00', status: 'done' };
const off = { ...one, id: '3', time: '12:00', status: 'cancelled' };
const list = [one, two, off];
const want = { name: 'Meena', serviceId: 's', date: '2026-12-16', time: '10:30', minutes: 30 };

test('days and times', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(timeOf(570), '09:30');
});

test('a time that is taken is refused, one that only touches or was cancelled is not', () => {
  assert.match(bookingProblem(list, want, hours), /already taken/);
  assert.equal(bookingProblem(list, want, { ...hours, capacity: 2 }), '');
  assert.equal(bookingProblem(list, { ...want, time: '11:00' }, hours), '');
  assert.equal(bookingProblem(list, { ...want, time: '12:00' }, hours), '');
  assert.equal(bookingProblem(list, { ...one, time: '10:15' }, hours, '1'), '');
});

test('a booking needs a name, a service, a day not gone by and a time within the hours', () => {
  assert.match(bookingProblem(list, { ...want, name: ' ' }, hours), /name/);
  assert.match(bookingProblem(list, { ...want, serviceId: '' }, hours), /service/);
  assert.match(bookingProblem(list, { ...want, date: '2026-12-15' }, hours), /gone by/);
  assert.match(bookingProblem(list, { ...want, time: '17:45' }, hours), /between 09:00 and 18:00/);
});

test('a customer cannot book an hour already past today; the desk can', () => {
  assert.match(bookingProblem(list, { ...want, time: '11:00' }, { ...hours, now: '15:00' }), /gone by today/);
  assert.equal(bookingProblem(list, { ...want, time: '11:00' }, hours), '');
  assert.equal(bookingProblem(list, { ...want, date: '2026-12-17', time: '11:00' }, { ...hours, now: '15:00' }), '');
});

test('a day in order with its figures, and the customers from the bookings', () => {
  assert.deepEqual(agenda(list, '2026-12-16').map((b) => b.id), ['2', '1']);
  assert.deepEqual(daySummary(list, '2026-12-16'), { count: 2, done: 1, expected: 1000, earned: 500 });
  assert.deepEqual(customers(list).map((c) => [c.name, c.bookings, c.visits, c.spent]), [['Asha', 1, 0, 0], ['Ravi', 1, 1, 500]]);
});
