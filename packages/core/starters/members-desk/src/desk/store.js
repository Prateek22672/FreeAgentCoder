import { useSyncExternalStore } from 'react';
import { DESK, STARTING_MEMBERS } from './config.js';
import { onServer, readSaved, writeSaved } from './saved.js';
import { addDays, beforeRenewal, checkInProblem, dayKey, dayName, daysBetween, isActive, memberProblem, planEnd, planStart, renewal, renewalProblem, round, undoProblem } from './plans.js';
import { newId } from './format.js';

/** Everything the desk keeps, in this browser's storage. Screens read it with useDesk() and change it through `desk`. */

/** A plan by its name, from config.js. */
export const planNamed = (name) => DESK.plans.find((p) => p.name === name);

/** Check-ins are kept for this many days; older ones go, so a year of busy days still fits in the browser. */
const KEEP_DAYS = 400;

const two = (n) => String(n).padStart(2, '0');
const clock = (date = new Date()) => `${two(date.getHours())}:${two(date.getMinutes())}`;

const asMember = (raw) => ({
  id: String(raw.id ?? newId()),
  name: String(raw.name ?? '').trim(),
  phone: String(raw.phone ?? '').trim(),
  plan: String(raw.plan ?? ''),
  joined: String(raw.joined ?? raw.start ?? dayKey()),
  start: String(raw.start ?? dayKey()),
  end: String(raw.end ?? dayKey()),
  sample: Boolean(raw.sample),
});

/**
 * The sample members the desk starts with, dated from today so the first screen always has something to do: one
 * midway through a long plan, plans ending tomorrow-ish, in five days and today, one ended three days ago, one who
 * joined today; months of payments before, and check-ins most days. Marked as samples, removed in one go.
 */
function samples() {
  const today = dayKey();
  // [days until the plan ends (null: midway, 'new': joined today), plans paid before this one]
  const shapes = [[null, 1], [2, 4], [5, 1], [-3, 2], ['new', 0], [0, 3]];
  const members = [];
  const payments = [];
  STARTING_MEMBERS.forEach((raw, i) => {
    const plan = planNamed(raw.plan) ?? DESK.plans[0];
    const [left, earlier] = shapes[i % shapes.length];
    let start;
    let end;
    if (left === 'new') {
      start = today;
      end = planEnd(start, plan);
    } else if (left === null) {
      start = addDays(today, -Math.floor((daysBetween(today, planEnd(today, plan)) + 1) / 2));
      end = planEnd(start, plan);
    } else {
      end = addDays(today, left);
      start = planStart(end, plan);
    }
    // The plans paid before this one, back to back.
    const periods = [{ from: start, to: end }];
    for (let k = 0; k < earlier; k++) {
      const to = addDays(periods[0].from, -1);
      periods.unshift({ from: planStart(to, plan), to });
    }
    const member = asMember({ ...raw, id: `s${i}`, plan: plan.name, joined: periods[0].from, start, end, sample: true });
    members.push(member);
    periods.forEach((period, k) => {
      if (period.from > today) return;
      const [y, m, d] = period.from.split('-').map(Number);
      payments.push({ id: `${member.id}p${k}`, memberId: member.id, kind: k === 0 ? 'join' : 'renewal', plan: plan.name, amount: round(plan.price), method: DESK.payments[(i + k) % DESK.payments.length], day: period.from, at: new Date(y, m - 1, d, 9 + i, 15).toISOString(), from: period.from, to: period.to });
    });
  });
  // Most days, each member came in while their plan ran; today the first, second and the one who joined have, a
  // little before now.
  const checkins = [];
  const midnight = new Date().setHours(0, 0, 0, 0);
  for (let back = 40; back >= 0; back--) {
    const day = addDays(today, -back);
    members.forEach((member, i) => {
      const came = back === 0 ? [0, 1, 4].includes(i) : (back * (i + 2) + i) % 7 < 4;
      if (!came || !isActive(member, day)) return;
      const time = back === 0 ? clock(new Date(Math.max(midnight, Date.now() - (95 - i * 20) * 60000))) : `${two(6 + ((i * 2 + back) % 13))}:${two((i * 17 + back * 7) % 60)}`;
      checkins.push({ memberId: member.id, day, time });
    });
  }
  return { members, payments: payments.sort((a, b) => b.at.localeCompare(a.at)), checkins: checkins.reverse() };
}

function usable(saved) {
  return saved && Array.isArray(saved.members) ? { members: saved.members, payments: Array.isArray(saved.payments) ? saved.payments : [], checkins: Array.isArray(saved.checkins) ? saved.checkins : [] } : null;
}

function load() {
  if (typeof localStorage === 'undefined' && !onServer()) return samples();
  return usable(readSaved(DESK.storageKey)) ?? samples();
}

let state = load();
const listeners = new Set();

function commit(next) {
  state = next;
  writeSaved(DESK.storageKey, state);
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined' && !onServer()) {
  // Another tab of the desk saved: show the same.
  window.addEventListener('storage', (event) => {
    if (event.key !== DESK.storageKey) return;
    const saved = usable(readSaved(DESK.storageKey));
    if (saved) {
      state = saved;
      listeners.forEach((listener) => listener());
    }
  });
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useDesk() {
  return useSyncExternalStore(subscribe, () => state);
}

const show = (day) => dayName(day, DESK.locale);

export const desk = {
  /**
   * Adds a member, or changes the one with this id; the end date is worked out from the plan and its start. A new
   * member's first payment is recorded when raw.method names how they paid. Returns { member } or { problem }.
   */
  saveMember(raw, id) {
    const was = state.members.find((m) => m.id === id);
    const problem = memberProblem(raw, DESK.plans, state.members, was?.id);
    if (problem) return { problem };
    const plan = planNamed(raw.plan);
    const same = was && was.plan === plan.name && was.start === raw.start;
    const end = same ? was.end : planEnd(raw.start, plan);
    const joined = was ? (raw.start < was.joined ? raw.start : was.joined) : raw.start;
    const member = asMember({ ...was, name: raw.name, phone: raw.phone, plan: plan.name, start: raw.start, end, joined, id: was?.id, sample: false });
    const paid = !was && raw.method ? [{ id: newId(), memberId: member.id, kind: 'join', plan: plan.name, amount: round(plan.price), method: raw.method, day: dayKey(), at: new Date().toISOString(), from: member.start, to: member.end }] : [];
    commit({ ...state, members: was ? state.members.map((m) => (m.id === was.id ? member : m)) : [member, ...state.members], payments: [...paid, ...state.payments] });
    return { member };
  },

  /** Takes a member out, with their payments and check-ins. */
  removeMember(id) {
    commit({ members: state.members.filter((m) => m.id !== id), payments: state.payments.filter((p) => p.memberId !== id), checkins: state.checkins.filter((c) => c.memberId !== id) });
  },

  removeSamples() {
    const kept = state.members.filter((m) => !m.sample);
    const ids = new Set(kept.map((m) => m.id));
    commit({ members: kept, payments: state.payments.filter((p) => ids.has(p.memberId)), checkins: state.checkins.filter((c) => ids.has(c.memberId)) });
  },

  /** Marks a member in today. Returns { checkin } or { problem }. */
  checkIn(memberId) {
    const today = dayKey();
    const problem = checkInProblem(state.members.find((m) => m.id === memberId), state.checkins, today, show);
    if (problem) return { problem };
    const checkin = { memberId, day: today, time: clock() };
    const oldest = addDays(today, -KEEP_DAYS);
    commit({ ...state, checkins: [checkin, ...state.checkins.filter((c) => c.day >= oldest)] });
    return { checkin };
  },

  /** Takes back today's check-in of a member (pressed by mistake). */
  takeBack(memberId) {
    const today = dayKey();
    commit({ ...state, checkins: state.checkins.filter((c) => !(c.memberId === memberId && c.day === today)) });
  },

  /** Renews a member on a plan, paid by `method`: the payment is recorded and the end date moved on. Returns { member, payment } or { problem }. */
  renew(memberId, planName, method) {
    const member = state.members.find((m) => m.id === memberId);
    const plan = planNamed(planName);
    const problem = renewalProblem(member, plan);
    if (problem) return { problem };
    const done = renewal(member, plan, dayKey());
    const payment = { id: newId(), ...done.payment, method, at: new Date().toISOString() };
    commit({ ...state, members: state.members.map((m) => (m.id === memberId ? done.member : m)), payments: [payment, ...state.payments] });
    return { member: done.member, payment };
  },

  /** Takes a renewal back: its payment goes and the member's plan and dates are as before. Returns {} or { problem }. */
  undoRenewal(paymentId) {
    const payment = state.payments.find((p) => p.id === paymentId);
    const member = payment && state.members.find((m) => m.id === payment.memberId);
    const problem = undoProblem(member, payment);
    if (problem) return { problem };
    commit({ ...state, members: state.members.map((m) => (m.id === member.id ? beforeRenewal(m, payment) : m)), payments: state.payments.filter((p) => p.id !== paymentId) });
    return {};
  },
};
