import { useSyncExternalStore } from 'react';
import { DESK, STARTING_MEMBERS } from './config.js';
import { onServer, readSaved, writeSaved } from './saved.js';
import { addMonths, feeHistory, monthKey, paymentProblem, round } from './fees.js';
import { newId } from './format.js';

/** Everything the desk keeps, in this browser's storage. Screens read it with useDesk() and change it through `desk`. */

const asMember = (raw) => ({
  id: String(raw.id ?? newId()),
  name: String(raw.name ?? '').trim(),
  group: String(raw.group ?? '').trim(),
  phone: String(raw.phone ?? '').trim(),
  fee: Math.max(0, round(Number(raw.fee) || 0)),
  joined: /^\d{4}-\d{2}$/.test(raw.joined) ? raw.joined : monthKey(),
  active: raw.active !== false,
  sample: Boolean(raw.sample),
  added: String(raw.added ?? ''),
  earlier: Array.isArray(raw.earlier) ? raw.earlier : [],
});

/**
 * The sample people the desk starts with: joined six months ago, so the first screen has six months to show, most
 * paid up, one paid in part this month and some not. Marked as samples, and removed in one go from the dashboard.
 */
function samples() {
  const now = monthKey();
  const members = STARTING_MEMBERS.map((raw, i) => asMember({ ...raw, id: `s${i}`, joined: addMonths(now, -5), sample: true }));
  const payments = members
    .flatMap((member, i) =>
      [-5, -4, -3, -2, -1, 0]
        .filter((back) => back < 0 || i % 3 === 0 || i === 2)
        .filter((back) => !(back === -1 && i % 4 === 1) && !(back === -3 && i === 4))
        .map((back) => {
          const month = addMonths(now, back);
          const [year, m] = month.split('-').map(Number);
          const amount = back === 0 && i === 2 ? round(member.fee / 2) : member.fee;
          return { id: `${member.id}${back}`, memberId: member.id, month, amount, method: DESK.payments[(i + back + 6) % DESK.payments.length], at: new Date(year, m - 1, 3 + i * 2).toISOString() };
        }),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  return { members, payments };
}

function load() {
  if (typeof localStorage === 'undefined' && !onServer()) return samples();
  const saved = readSaved(DESK.storageKey);
  return saved && Array.isArray(saved.members) ? saved : samples();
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
    const saved = readSaved(DESK.storageKey);
    if (saved && Array.isArray(saved.members)) {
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

export const desk = {
  /** Adds a person, or changes the one with this id. Returns { member } or { problem }. */
  saveMember(raw, id) {
    if (!String(raw.name ?? '').trim()) return { problem: 'Type a name.' };
    if (!(Number(raw.fee) > 0)) return { problem: 'Type the monthly fee.' };
    const was = state.members.find((m) => m.id === id);
    const today = new Date().toDateString();
    const earlier = was ? feeHistory(was, round(Number(raw.fee)), monthKey(), today) : [];
    const member = asMember({ ...was, ...raw, id: was?.id, sample: false, added: was ? was.added : today, earlier });
    commit({ ...state, members: was ? state.members.map((m) => (m.id === id ? member : m)) : [member, ...state.members] });
    return { member };
  },

  /** Takes a person and their payments out. */
  removeMember(id) {
    commit({ members: state.members.filter((m) => m.id !== id), payments: state.payments.filter((p) => p.memberId !== id) });
  },

  removeSamples() {
    const kept = state.members.filter((m) => !m.sample);
    commit({ members: kept, payments: state.payments.filter((p) => kept.some((m) => m.id === p.memberId)) });
  },

  /** Records money received for a month. Returns { payment } or { problem }. */
  pay(memberId, month, amount, method) {
    const member = state.members.find((m) => m.id === memberId);
    const problem = paymentProblem(member, state.payments, month, amount);
    if (problem) return { problem };
    const payment = { id: newId(), memberId, month, amount: round(amount), method, at: new Date().toISOString() };
    commit({ ...state, payments: [payment, ...state.payments] });
    return { payment };
  },

  /** Takes back what was recorded for a person for a month. */
  unpay(memberId, month) {
    commit({ ...state, payments: state.payments.filter((p) => !(p.memberId === memberId && p.month === month)) });
  },
};
