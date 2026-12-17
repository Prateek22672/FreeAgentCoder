import { useSyncExternalStore } from 'react';
import { DESK, SAMPLE_BILLS, STARTING_ITEMS } from './config.js';
import { onServer, readSaved, writeSaved } from './saved.js';
import { applyReturn, applySale, billProblem, makeInvoice, makeReturn, nextNumber, repriced, returnProblem, round, totals } from './billing.js';
import { marginText, money, newId, plural } from './format.js';

/**
 * Everything the desk keeps, in this browser's storage: items, invoices, returns and the activity log. Screens read it
 * with useDesk() and change it only through `desk`, so every sale, stock change and return is logged.
 */

const EMPTY = { items: [], invoices: [], returns: [], log: [], margins: {}, shopMargin: null };

const asMargin = (m) => (m && ['percent', 'markup', 'fixed'].includes(m.type) && m.value !== '' && Number(m.value) >= 0 ? { type: m.type, value: Number(m.value) } : null);

/** A whole number of 0 or more, or null when none was given. */
const count = (value) => (value === '' || value === null || value === undefined || !(Number(value) >= 0) ? null : Math.floor(Number(value)));

/** The item's own details set in config.js (itemFields: weight, purity, code…), as numbers, dates or text. */
const details = (raw) =>
  Object.fromEntries(
    (DESK.itemFields ?? []).map((field) => {
      const value = raw[field.key];
      if (field.number) return [field.key, value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value)];
      return [field.key, String(value ?? '').trim()];
    }),
  );

const asItem = (raw) => ({
  ...details(raw),
  id: String(raw.id ?? newId()),
  name: String(raw.name ?? raw.title ?? 'Item'),
  category: String(raw.category ?? ''),
  cost: Math.max(0, round(Number(raw.cost ?? raw.costPrice) || 0)),
  margin: asMargin(raw.margin),
  price: round(Number(raw.price) || 0),
  stock: Math.max(0, Math.floor(Number(raw.stock ?? raw.qty ?? raw.quantity) || 0)),
  // Its own reorder level; none, and the shop's (DESK.lowStock) is used.
  reorder: count(raw.reorder ?? raw.reorderLevel),
});

/** The stock at which an item needs ordering again: its own reorder level, else the shop's. */
export const reorderAt = (item) => (Number.isFinite(item.reorder) ? item.reorder : DESK.lowStock);

/** With pricing on, an item bought at a cost sells at that cost plus its margin. */
const priced = (items, margins, shopMargin) => (DESK.pricing ? repriced(items, margins, shopMargin ?? DESK.margin) : items);
const fresh = (list) => ({ ...EMPTY, items: priced(list.map(asItem), {}, null) });

/**
 * A week of example bills over the example items, so the first screen shows how a day looks instead of nothing.
 * Each is marked `sample`; removeSamples() takes them away and puts their stock back.
 */
function withSampleBills(base) {
  if (!SAMPLE_BILLS || !base.items.length) return base;
  const names = ['Asha Rao', '', 'Meena Iyer', 'Ravi Kumar', '', 'Priya Nair', 'Imran Sheikh', '', 'Karan Singh', 'Neha Joshi', '', 'Farah Khan'];
  // [days back, hour, the items on the bill]; today's bills are placed in the hours just gone.
  const plan = [[6, 11, 0], [6, 17, 1, 2], [5, 12, 3], [4, 10, 0, 4], [4, 18, 2], [3, 13, 1], [2, 11, 3, 0], [2, 16, 4], [1, 12, 2, 1], [1, 19, 0], [0, 0, 1], [0, 0, 3, 2]];
  const now = new Date();
  let items = base.items;
  const invoices = [];
  const log = [];
  plan.forEach(([back, hour, ...picks], i) => {
    const at = back === 0 ? new Date(now.getTime() - (plan.length - i) * 41 * 60000) : new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, hour, (i * 17) % 60);
    const lines = [...new Set(picks.map((k) => k % items.length))]
      .map((k) => items[k])
      .filter((item) => item.stock >= 1 && item.price > 0)
      .map((item) => ({ itemId: item.id, name: item.name, price: item.price, cost: item.cost, qty: 1 }));
    if (!lines.length) return;
    const payment = DESK.payments[i % DESK.payments.length];
    const number = nextNumber(invoices);
    const total = totals(lines, null, DESK.tax.rate).total;
    const invoice = { ...makeInvoice({ number, lines, discount: null, taxName: DESK.tax.name, taxRate: DESK.tax.rate, customer: { name: names[i % names.length] }, payment, received: total, at: at.toISOString() }), sample: true };
    items = applySale(items, invoice.lines);
    invoices.unshift(invoice);
    log.unshift({ id: `sample-${i}`, at: invoice.at, kind: 'sale', text: `Sale ${number}${invoice.customer.name ? ` to ${invoice.customer.name}` : ''}: ${money(invoice.total)} by ${payment} (example)`, sample: true });
  });
  return { ...base, items, invoices, log };
}

function load() {
  if (typeof localStorage === 'undefined' && !onServer()) return withSampleBills(fresh(STARTING_ITEMS));
  const saved = readSaved(DESK.storageKey);
  if (saved && Array.isArray(saved.items)) return { ...EMPTY, ...saved };
  // The stock the app kept before it became a desk, so nothing counted is lost.
  const before = DESK.oldItemsKey ? readSaved(DESK.oldItemsKey) : null;
  return Array.isArray(before) && before.length ? fresh(before) : withSampleBills(fresh(STARTING_ITEMS));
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
  /** Takes the example bills away and puts back the stock they took. */
  removeSamples() {
    const examples = state.invoices.filter((inv) => inv.sample);
    const back = new Map();
    for (const inv of examples) for (const line of inv.lines) back.set(line.itemId, (back.get(line.itemId) ?? 0) + line.qty);
    const items = state.items.map((item) => (back.has(item.id) ? { ...item, stock: item.stock + back.get(item.id) } : item));
    const gone = new Set(examples.map((inv) => inv.id));
    commit({ ...state, items, invoices: state.invoices.filter((inv) => !inv.sample), returns: state.returns.filter((r) => !gone.has(r.invoiceId)), log: state.log.filter((e) => !e.sample) });
  },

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
    const bought = DESK.pricing && Number(raw.cost) > 0;
    if (!bought && (!(Number(raw.price) >= 0) || raw.price === '' || raw.price === undefined)) return { problem: DESK.pricing ? 'Give the item its cost price.' : 'Give the item a price.' };
    const [item] = priced([asItem({ ...raw, name, id: newId() })], state.margins, state.shopMargin);
    commit({ ...state, items: [item, ...state.items], log: [entry('item', `Added ${item.name} at ${money(item.price)}, ${item.stock} in stock`), ...state.log] });
    return { item };
  },

  /** Changes an item's name, category, price or counted stock. Returns { item } or { problem }. */
  updateItem(id, changes) {
    const was = state.items.find((item) => item.id === id);
    if (!was) return { problem: 'That item is gone.' };
    const [item] = priced([asItem({ ...was, ...changes, id })], state.margins, state.shopMargin);
    if (!item.name.trim()) return { problem: 'Give the item a name.' };
    const log = [];
    if (item.stock !== was.stock) log.push(stockLine(was, item.stock, 'counted'));
    if (item.price !== was.price) log.push(entry('item', `${item.name}: price ${money(was.price)} to ${money(item.price)}`));
    if (item.name !== was.name || item.category !== was.category) log.push(entry('item', `Renamed ${was.name} to ${item.name}${item.category ? ` (${item.category})` : ''}`));
    commit({ ...state, items: state.items.map((i) => (i.id === id ? item : i)), log: [...log, ...state.log] });
    return { item };
  },

  /** Sets the margin of a category, or of every item (category ''); null gives a category back to the shop's. */
  setMargin(category, margin) {
    const margins = { ...state.margins };
    let shopMargin = state.shopMargin ?? DESK.margin;
    const set = asMargin(margin);
    if (!category) shopMargin = set ?? DESK.margin;
    else if (set) margins[category] = set;
    else delete margins[category];
    const note = entry('item', `Margin for ${category || 'every item'}: ${marginText(set)}`);
    commit({ ...state, margins, shopMargin, items: priced(state.items, margins, shopMargin), log: [note, ...state.log] });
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
