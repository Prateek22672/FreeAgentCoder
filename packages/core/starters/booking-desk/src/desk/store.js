import { useSyncExternalStore } from 'react';
import { DESK, STARTING_SERVICES } from './config.js';
import { onServer, readSaved, writeSaved } from './saved.js';
import { addDays, bookingProblem, dayKey, minutesOf, timeOf } from './booking.js';
import { newId } from './format.js';

/** Everything the desk keeps, in this browser's storage. Screens read it with useDesk() and change it through `desk`. */

const asService = (raw) => ({
  id: String(raw.id ?? newId()),
  name: String(raw.name ?? '').trim(),
  price: Math.max(0, Number(raw.price) || 0),
  minutes: Math.max(5, Math.floor(Number(raw.minutes) || 30)),
});

/**
 * Two weeks of example bookings (the past week done, today, the week ahead), so the first screen shows how the desk
 * looks at work instead of an empty day. Each is marked `sample`; removeSamples() takes them away in one click.
 */
function samples() {
  const services = STARTING_SERVICES.map((raw, i) => asService({ ...raw, id: `s${i}` }));
  const open = minutesOf(DESK.open);
  const close = minutesOf(DESK.close);
  const people = [
    ['Asha Rao', '9876543210'],
    ['Ravi Kumar', '9123456780'],
    ['Meena Iyer', '9988776655'],
    ['Priya Nair', '9090909090'],
    ['Imran Sheikh', '9812345678'],
    ['Karan Singh', '9822334455'],
    ['Neha Joshi', '9900112233'],
  ];
  const now = new Date();
  const later = now.getHours() * 60 + now.getMinutes();
  const today = dayKey();
  const bookings = [];
  // [days from today, how many that day]
  const days = [[-6, 3], [-5, 4], [-4, 2], [-3, 4], [-2, 3], [-1, 5], [0, 5], [1, 3], [2, 4], [3, 2], [4, 3], [5, 1], [6, 2]];
  let n = 0;
  for (const [offset, count] of days) {
    let at = open + 30 * (Math.abs(offset) % 3);
    for (let k = 0; k < count && services.length; k++) {
      const service = services[n % services.length];
      if (at + service.minutes > close) break;
      const [name, phone] = people[n % people.length];
      const over = offset < 0 || (offset === 0 && at + service.minutes <= later);
      bookings.push({ id: `b${n}`, name, phone, extra: '', note: '', serviceId: service.id, service: service.name, price: service.price, minutes: service.minutes, date: addDays(today, offset), time: timeOf(at), status: over ? (n % 9 === 4 ? 'cancelled' : 'done') : 'booked', sample: true });
      at += service.minutes + 30 + 15 * (n % 3);
      n += 1;
    }
  }
  return { services, bookings };
}

function load() {
  if (typeof localStorage === 'undefined' && !onServer()) return samples();
  const saved = readSaved(DESK.storageKey);
  return saved && Array.isArray(saved.bookings) ? saved : samples();
}

let state = load();
const listeners = new Set();

function commit(next) {
  state = next;
  writeSaved(DESK.storageKey, state);
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined' && !onServer()) {
  // Another tab (the booking page) saved: show the same.
  window.addEventListener('storage', (event) => {
    if (event.key !== DESK.storageKey) return;
    const saved = readSaved(DESK.storageKey);
    if (saved && Array.isArray(saved.bookings)) {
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
  /** Adds a booking, or changes the one with this id. Returns { booking } or { problem }. */
  saveBooking(raw, id, byCustomer) {
    const service = state.services.find((s) => s.id === raw.serviceId);
    const was = state.bookings.find((b) => b.id === id);
    const booking = {
      id: was?.id ?? newId(),
      name: String(raw.name ?? '').trim(),
      phone: String(raw.phone ?? '').trim(),
      extra: String(raw.extra ?? '').trim(),
      note: String(raw.note ?? '').trim(),
      serviceId: service?.id ?? '',
      service: service?.name ?? '',
      // A booking keeps the price it was made at, unless its service changes.
      price: was && was.serviceId === service?.id ? was.price : (service?.price ?? 0),
      minutes: service?.minutes ?? 30,
      date: raw.date,
      time: raw.time,
      status: was?.status === 'done' ? 'done' : 'booked',
    };
    const clock = new Date();
    const now = byCustomer ? timeOf(clock.getHours() * 60 + clock.getMinutes()) : undefined;
    const problem = bookingProblem(state.bookings, booking, { capacity: DESK.capacity, open: DESK.open, close: DESK.close, now }, id);
    if (problem) return { problem };
    commit({ ...state, bookings: was ? state.bookings.map((b) => (b.id === id ? booking : b)) : [...state.bookings, booking] });
    return { booking };
  },

  setStatus(id, status) {
    commit({ ...state, bookings: state.bookings.map((b) => (b.id === id ? { ...b, status } : b)) });
  },

  saveService(raw, id) {
    if (!String(raw.name ?? '').trim()) return { problem: 'Give the service a name.' };
    if (!(Number(raw.price) >= 0) || raw.price === '') return { problem: 'Give the service a price.' };
    const service = asService({ ...raw, id });
    commit({ ...state, services: id ? state.services.map((s) => (s.id === id ? service : s)) : [...state.services, service] });
    return { service };
  },

  removeService(id) {
    commit({ ...state, services: state.services.filter((s) => s.id !== id) });
  },

  removeSamples() {
    commit({ ...state, bookings: state.bookings.filter((b) => !b.sample) });
  },
};
