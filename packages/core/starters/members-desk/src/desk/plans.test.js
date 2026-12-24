// The desk's plan, renewal and check-in rules. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  beforeRenewal,
  byPlan,
  checkInProblem,
  checkinsOn,
  collected,
  daysBetween,
  endedList,
  endingSoon,
  isDay,
  memberProblem,
  planEnd,
  planStart,
  renewal,
  renewalStart,
  statusOf,
  undoProblem,
  used,
} from './plans.js';

const monthly = { name: 'Monthly', months: 1, price: 1500 };
const quarterly = { name: 'Quarterly', months: 3, price: 4000 };
const yearly = { name: 'Yearly', months: 12, price: 14000 };
const weekly = { name: 'Weekly', days: 7, price: 500 };
const plans = [monthly, quarterly, yearly];
const today = '2026-12-17';

const asha = { id: 'a', name: 'Asha', phone: '98765 43210', plan: 'Yearly', joined: '2026-06-01', start: '2026-06-01', end: '2027-05-31' };
const ravi = { id: 'r', name: 'Ravi', phone: '', plan: 'Monthly', joined: '2026-07-19', start: '2026-11-19', end: '2026-12-18' };
const meena = { id: 'm', name: 'Meena', phone: '', plan: 'Quarterly', joined: '2026-09-23', start: '2026-09-23', end: '2026-12-22' };
const imran = { id: 'i', name: 'Imran', phone: '', plan: 'Monthly', joined: '2026-10-15', start: '2026-11-15', end: '2026-12-14' };
const karan = { id: 'k', name: 'Karan', phone: '', plan: 'Monthly', joined: '2026-11-18', start: '2026-11-18', end: '2026-12-17' };
const later = { id: 'l', name: 'Later', phone: '', plan: 'Monthly', joined: '2026-12-20', start: '2026-12-20', end: '2027-01-19' };
const old = { id: 'o', name: 'Old', phone: '', plan: 'Monthly', joined: '2026-01-01', start: '2026-08-01', end: '2026-08-31' };
const members = [asha, ravi, meena, imran, karan, later, old];

test('days: real ones only, across month and year ends', () => {
  assert.equal(isDay('2026-02-28'), true);
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(isDay('17/12/2026'), false);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(daysBetween('2026-12-17', '2027-01-01'), 15);
  assert.equal(daysBetween('2026-12-17', '2026-12-14'), -3);
});

test('a plan ends the day before the same date its months later', () => {
  assert.equal(planEnd('2026-01-01', monthly), '2026-01-31');
  assert.equal(planEnd('2026-01-15', quarterly), '2026-04-14');
  assert.equal(planEnd('2026-12-17', yearly), '2027-12-16');
  assert.equal(planEnd('2026-12-17', weekly), '2026-12-23');
});

test('a plan that starts on a day the end month does not have runs to the end of the month before', () => {
  assert.equal(planEnd('2026-01-31', monthly), '2026-02-28');
  assert.equal(planEnd('2028-01-31', monthly), '2028-02-29');
  assert.equal(planEnd('2026-01-29', monthly), '2026-02-28');
  assert.equal(planEnd('2026-03-31', monthly), '2026-04-30');
  assert.equal(planEnd('2028-02-29', yearly), '2029-02-28');
  assert.equal(planEnd('2026-11-30', quarterly), '2027-02-28');
});

test('a plan dated by its end starts its length before the day after', () => {
  assert.equal(planStart('2026-12-18', monthly), '2026-11-19');
  assert.equal(planEnd(planStart('2026-12-18', monthly), monthly), '2026-12-18');
  assert.equal(planStart('2026-12-23', weekly), '2026-12-17');
});

test('a renewal starts the day after a plan that still runs, else today', () => {
  assert.equal(renewalStart(ravi, today), '2026-12-19');
  assert.equal(renewalStart(karan, today), '2026-12-18');
  assert.equal(renewalStart(imran, today), today);
  const { member, payment } = renewal(ravi, quarterly, today);
  assert.deepEqual([member.plan, member.start, member.end], ['Quarterly', '2026-12-19', '2027-03-18']);
  assert.deepEqual([payment.amount, payment.day, payment.from, payment.to, payment.kind], [4000, today, '2026-12-19', '2027-03-18', 'renewal']);
  assert.deepEqual(payment.was, { plan: 'Monthly', start: '2026-11-19', end: '2026-12-18' });
  assert.deepEqual(renewal(imran, monthly, today).member.end, '2027-01-16');
});

test('a renewal is undone only while the plan is still the one it set', () => {
  const { member, payment } = renewal(ravi, quarterly, today);
  assert.equal(undoProblem(member, payment), '');
  assert.deepEqual(beforeRenewal(member, payment), ravi);
  assert.match(undoProblem({ ...member, end: '2027-04-01' }, payment), /changed since/);
  assert.match(undoProblem(member, { ...payment, kind: 'join' }), /no renewal/);
});

test('where each member stands: active, ending in so many days, ended, or not started', () => {
  assert.deepEqual(statusOf(asha, today), { key: 'active', days: 165, label: 'Active', tone: 'good' });
  assert.equal(statusOf(ravi, today).label, 'Ends tomorrow');
  assert.equal(statusOf(meena, today).label, 'Ends in 5 days');
  assert.equal(statusOf(karan, today).label, 'Ends today');
  assert.equal(statusOf(imran, today).label, 'Ended 3 days ago');
  assert.equal(statusOf(later, today).label, 'Starts in 3 days');
  assert.equal(statusOf(meena, today, 3).key, 'active');
});

test('the reminder list: plans ending within the days given, the soonest first; and who ended lately', () => {
  assert.deepEqual(endingSoon(members, today, 7).map((m) => m.name), ['Karan', 'Ravi', 'Meena']);
  assert.deepEqual(endingSoon(members, today, 1).map((m) => m.name), ['Karan', 'Ravi']);
  assert.deepEqual(endedList(members, today, 30).map((m) => m.name), ['Imran']);
  assert.deepEqual(endedList(members, today, 200).map((m) => m.name), ['Imran', 'Old']);
});

test('a check-in: once a day, and only while the plan runs', () => {
  const checkins = [{ memberId: 'a', day: today, time: '07:10' }, { memberId: 'r', day: today, time: '08:30' }, { memberId: 'a', day: '2026-12-16', time: '06:50' }];
  assert.match(checkInProblem(asha, checkins, today), /already checked in/);
  assert.equal(checkInProblem(meena, checkins, today), '');
  assert.match(checkInProblem(imran, checkins, today), /ended on 2026-12-14\. Renew/);
  assert.match(checkInProblem(later, checkins, today), /starts on 2026-12-20/);
  assert.match(checkInProblem(undefined, checkins, today), /no longer/);
  assert.deepEqual(checkinsOn(checkins, today).map((c) => c.memberId), ['r', 'a']);
});

test('the money: what came in this month, and of it the renewals', () => {
  const payments = [
    { memberId: 'a', kind: 'join', amount: 14000, day: '2026-06-01' },
    { memberId: 'r', kind: 'renewal', amount: 1500, day: '2026-11-19' },
    { memberId: 'k', kind: 'join', amount: 1500, day: '2026-12-02' },
    { memberId: 'm', kind: 'renewal', amount: 4000, day: '2026-12-17' },
  ];
  assert.equal(collected(payments, '2026-12'), 5500);
  assert.equal(collected(payments, '2026-12', 'renewal'), 4000);
  assert.equal(collected(payments, '2026-10'), 0);
});

test('active members by plan, the most taken first', () => {
  assert.deepEqual(byPlan(members, plans, today), [{ name: 'Monthly', value: 2 }, { name: 'Quarterly', value: 1 }, { name: 'Yearly', value: 1 }]);
  assert.equal(used(karan, today), 1);
  assert.equal(used({ ...ravi, start: '2026-12-19', end: '2027-01-18' }, today), 0);
});

test('a member needs a name, a plan, a real start day, and a phone number no one else has', () => {
  const raw = { name: 'Neha', phone: '', plan: 'Monthly', start: today };
  assert.equal(memberProblem(raw, plans, members), '');
  assert.match(memberProblem({ ...raw, name: ' ' }, plans, members), /name/);
  assert.match(memberProblem({ ...raw, plan: 'Daily' }, plans, members), /plan/);
  assert.match(memberProblem({ ...raw, start: '2026-02-30' }, plans, members), /starts/);
  assert.match(memberProblem({ ...raw, phone: '12345' }, plans, members), /in full/);
  assert.match(memberProblem({ ...raw, phone: '+91 98765 43210' }, plans, members), /Asha already has/);
  assert.equal(memberProblem({ ...asha, start: asha.start }, plans, members, 'a'), '');
});
