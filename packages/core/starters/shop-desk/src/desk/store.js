import { useSyncExternalStore } from 'react';
import { DESK, STARTING_ITEMS } from './config.js';
import { applyReturn, applySale, billProblem, makeInvoice, makeReturn, nextNumber, returnProblem, round, totals } from './billing.js';
import { money, newId, plural } from './format.js';

/**
 * Everything the desk keeps, in this browser's storage: items, invoices, returns and the activity log. Screens read it
 * with useDesk() and change it only through `desk`, so every sale, stock change and return is logged.
 */

const EMPTY = { items: [], invoices: [], returns: [], log: [] };

const asItem = (raw) => ({
  id: String(raw.id ?? newId()),
  name: String(raw.name ?? raw.title ?? 'Item'),
  category: String(raw.category ?? ''),
  price: round(Number(raw.price) || 0),
  stock: Math.max(0, Math.floor(Number(raw.stock ?? raw.qty ?? raw.quantity) || 0)),
});

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function load() {
  if (typeof localStorage === 'undefined') return { ...EMPTY, items: STARTING_ITEMS.map(asItem) };
  const saved = readJson(DESK.storageKey);
  if (saved && Array.isArray(saved.items)) return { ...EMPTY, ...saved };
  // The stock the app kept before it became a desk, so nothing counted is lost.
  const before = DESK.oldItemsKey ? readJson(DESK.oldItemsKey) : null;
  return { ...EMPTY, items: (Array.isArray(before) && before.length ? before : STARTING_ITEMS).map(asItem) };
}

let state = load();
const listeners = new Set();

function commit(next) {
  state = next;
  try {
    localStorage.setItem(DESK.storageKey, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the desk keeps working for this visit.
  }
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  // Another tab of the desk saved: show the same.
  window.addEventListener('storage', (event) => {
    if (event.key !== DESK.storageKey) return;
    const saved = readJson(DESK.storageKey);
    if (saved && Array.isArray(saved.items)) {
      state = { ...EMPTY, ...saved };
      listeners.forEach((listener) => listener());
    }
  });
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The desk's data, kept up to date in any screen. */
export function useDesk() {
  return useSyncExternalStore(subscribe, () => state);
}

const entry = (kind, text) => ({ id: newId(), at: new Date().toISOString(), kind, text });
const stockLine = (item, after, why) => entry('stock', `${item.name}: stock ${item.stock} to ${after} (${why})`);

export const desk = {
  /** Saves a bill as an invoice and takes its items out of stock. Returns { invoice } or { problem }. */
  saveInvoice({ lines, discount, customer, payment, received }) {
    const sum = totals(lines, discount, DESK.tax.rate);
    const problem = billProblem(lines, state.items, payment, received, sum.total);
    if (problem) return { problem };
    const number = nextNumber(state.invoices);
    const invoice = makeInvoice({ number, lines, discount, taxName: DESK.tax.name, taxRate: DESK.tax.rate, customer, payment, received, at: new Date().toISOString() });
    const items = applySale(state.items, invoice.lines);
    const moved = state.items.filter((item, i) => items[i].stock !== item.stock).map((item) => stockLine(item, items[state.items.indexOf(item)].stock, `sale ${number}`));
    const who = invoice.customer.name ? ` to ${invoice.customer.name}` : '';
    const sale = entry('sale', `Sale ${number}${who}: ${plural(invoice.lines.reduce((n, l) => n + l.qty, 0), 'item')}, ${money(invoice.total)} by ${payment}`);
    commit({ ...state, items, invoices: [invoice, ...state.invoices], log: [sale, ...moved, ...state.log] });
    return { invoice };
  },

  /** Adds an item to the inventory. Returns { item } or { problem }. */
  addItem(raw) {
    const name = String(raw.name ?? '').trim();
    if (!name) return { problem: 'Give the item a name.' };
    if (!(Number(raw.price) >= 0) || raw.price === '') return { problem: 'Give the item a price.' };
    const item = asItem({ ...raw, name, id: newId() });
    commit({ ...state, items: [item, ...state.items], log: [entry('item', `Added ${item.name} at ${money(item.price)}, ${item.stock} in stock`), ...state.log] });
    return { item };
  },

  /** Changes an item's name, category, price or counted stock. Returns { item } or { problem }. */
  updateItem(id, changes) {
    const was = state.items.find((item) => item.id === id);
    if (!was) return { problem: 'That item is gone.' };
    const item = asItem({ ...was, ...changes, id });
    if (!item.name.trim()) return { problem: 'Give the item a name.' };
    const log = [];
    if (item.stock !== was.stock) log.push(stockLine(was, item.stock, 'counted'));
    if (item.price !== was.price) log.push(entry('item', `${item.name}: price ${money(was.price)} to ${money(item.price)}`));
    if (item.name !== was.name || item.category !== was.category) log.push(entry('item', `Renamed ${was.name} to ${item.name}${item.category ? ` (${item.category})` : ''}`));
    commit({ ...state, items: state.items.map((i) => (i.id === id ? item : i)), log: [...log, ...state.log] });
    return { item };
  },

  /** Adds to or takes from an item's stock, never below zero. */
  adjustStock(id, by, why = 'adjusted') {
    const was = state.items.find((item) => item.id === id);
    if (!was) return;
    const stock = Math.max(0, was.stock + by);
    if (stock === was.stock) return;
    commit({ ...state, items: state.items.map((i) => (i.id === id ? { ...i, stock } : i)), log: [stockLine(was, stock, why), ...state.log] });
  },

  /** Records a return against an invoice and puts the items back in stock. Returns { record } or { problem }. */
  saveReturn({ invoiceId, wanted, method, reason }) {
    const invoice = state.invoices.find((inv) => inv.id === invoiceId);
    if (!invoice) return { problem: 'That invoice was not found.' };
    const problem = returnProblem(invoice, state.returns, wanted);
    if (problem) return { problem };
    const record = makeReturn({ id: `RET-${String(state.returns.length + 1).padStart(4, '0')}`, invoice, returns: state.returns, wanted, method, reason, at: new Date().toISOString() });
    const items = applyReturn(state.items, record.lines);
    const moved = state.items.filter((item, i) => items[i].stock !== item.stock).map((item) => stockLine(item, items[state.items.indexOf(item)].stock, `return ${record.id}`));
    const back = entry('return', `Return ${record.id} on ${invoice.number}: ${plural(record.lines.reduce((n, l) => n + l.qty, 0), 'item')}, refund ${money(record.amount)} by ${method}`);
    commit({ ...state, items, returns: [record, ...state.returns], log: [back, ...moved, ...state.log] });
    return { record };
  },
};
