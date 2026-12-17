// The desk's fee rules. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, dueList, feeFor, feeHistory, monthSummary, owedMonths, paidFor, paymentProblem } from './fees.js';

const asha = { id: 'a', name: 'Asha', fee: 1000, joined: '2026-10', active: true };
const ravi = { id: 'r', name: 'Ravi', fee: 800, joined: '2026-12', active: true };
const gone = { id: 'g', name: 'Gone', fee: 500, joined: '2026-01', active: false };
const payments = [
  { memberId: 'a', month: '2026-10', amount: 1000 },
  { memberId: 'a', month: '2026-12', amount: 400 },
];

test('months go on across a year end', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
});

test('what is owed: every month since joining that is not fully paid', () => {
  assert.equal(paidFor(payments, 'a', '2026-12'), 400);
  assert.deepEqual(owedMonths(asha, payments, '2026-12'), [{ month: '2026-11', left: 1000 }, { month: '2026-12', left: 600 }]);
  assert.deepEqual(owedMonths(ravi, payments, '2026-11'), []);
});

test('a raise counts from its month, and the months before keep the old fee', () => {
  const raised = { ...asha, fee: 1200, earlier: feeHistory(asha, 1200, '2026-12', 'today') };
  assert.equal(feeFor(raised, '2026-10'), 1000);
  assert.equal(feeFor(raised, '2026-12'), 1200);
  assert.deepEqual(owedMonths(raised, payments, '2026-12'), [{ month: '2026-11', left: 1000 }, { month: '2026-12', left: 800 }]);
  assert.deepEqual(feeHistory(raised, 1300, '2026-12', 'today'), raised.earlier);
  assert.deepEqual(feeHistory({ ...asha, added: 'today' }, 900, '2026-12', 'today'), []);
});

test('the reminder list leaves out who has left and puts the most owed first', () => {
  const due = dueList([ravi, asha, gone], payments, '2026-12');
  assert.deepEqual(due.map((d) => [d.member.name, d.total]), [['Asha', 1600], ['Ravi', 800]]);
});

test('a month: collected, still due and who has paid', () => {
  assert.deepEqual(monthSummary([asha, ravi, gone], payments, '2026-12'), { collected: 400, due: 1400, paid: 0, owing: 2 });
  assert.deepEqual(monthSummary([asha, ravi], payments, '2026-10'), { collected: 1000, due: 0, paid: 1, owing: 0 });
});

test('a payment cannot be empty, repeat a paid month or be more than is due', () => {
  assert.match(paymentProblem(asha, payments, '2026-12', 0), /amount/);
  assert.match(paymentProblem(asha, payments, '2026-10', 100), /already paid/);
  assert.match(paymentProblem(asha, payments, '2026-12', 700), /Only 600/);
  assert.equal(paymentProblem(asha, payments, '2026-12', 600), '');
});
