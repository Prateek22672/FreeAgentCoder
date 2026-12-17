/**
 * The shop desk's rules: bill totals, stock and returns. Plain functions with no React or browser in them, so
 * billing.test.js can prove them with `npm test`.
 */

/** Money to two places, without 0.1 + 0.2 drift. */
export const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const whole = (n) => Math.max(0, Math.floor(Number(n) || 0));

/**
 * The selling price of an item bought at cost. Its margin is the profit as a share of the selling price ('percent':
 * cost 900 at 10% sells at 1000), as a share of the cost ('markup') or as a fixed amount ('fixed').
 */
export function priceFrom(cost, margin) {
  const paid = Math.max(0, Number(cost) || 0);
  const value = Math.max(0, Number(margin?.value) || 0);
  const price = margin?.type === 'fixed' ? paid + value : margin?.type === 'markup' ? paid * (1 + value / 100) : paid / (1 - Math.min(value, 95) / 100);
  // A cost in whole money sells at a whole price, as shops mark them.
  return Number.isInteger(paid) ? Math.round(price) : round(price);
}

/** Each item's selling price from its own margin, else its category's, else the shop's. With no cost, its price stays. */
export function repriced(items, byCategory = {}, shop) {
  return items.map((item) => (item.cost > 0 ? { ...item, price: priceFrom(item.cost, item.margin ?? byCategory[item.category] ?? shop) } : item));
}

/** What the shop made on an invoice: price over cost, after the discount, less what came back. Never shown to a customer. */
export function profitOf(invoice, returns = []) {
  const share = invoice.subtotal > 0 ? (invoice.subtotal - invoice.discount.amount) / invoice.subtotal : 0;
  return round(invoice.lines.reduce((n, line) => n + (line.cost > 0 ? (line.price * share - line.cost) * (line.qty - returnedQty(returns, invoice.id, line.itemId)) : 0), 0));
}

/** One line of a bill: its price times its quantity. */
export function lineAmount(line) {
  return round(Math.max(0, Number(line.price) || 0) * whole(line.qty));
}

/**
 * A bill's figures. discount is { type: 'percent' | 'fixed', value }; a percentage is capped at 100 and a fixed amount
 * at the subtotal. Tax is charged on what is left after the discount.
 */
export function totals(lines, discount, taxRate = 0) {
  const subtotal = round(lines.reduce((sum, line) => sum + lineAmount(line), 0));
  const value = Math.max(0, Number(discount?.value) || 0);
  const off = discount?.type === 'fixed' ? Math.min(value, subtotal) : (subtotal * Math.min(value, 100)) / 100;
  const discountAmount = round(off);
  const taxable = round(subtotal - discountAmount);
  const tax = round((taxable * Math.max(0, Number(taxRate) || 0)) / 100);
  return { subtotal, discount: discountAmount, taxable, tax, total: round(taxable + tax) };
}

/** The change to give back; below zero means the customer has paid too little. */
export function changeDue(total, received) {
  return round((Number(received) || 0) - total);
}

/** What stops a bill from being saved, or '' when it can be. */
export function billProblem(lines, items, payment, received, total) {
  if (!lines.length) return 'Add at least one item to the bill.';
  for (const line of lines) {
    const item = items.find((i) => i.id === line.itemId);
    if (!(Number(line.qty) >= 1) || !Number.isInteger(Number(line.qty))) return `Give ${line.name} a whole quantity of at least 1.`;
    if (!(Number(line.price) >= 0) || line.price === '') return `Give ${line.name} a price.`;
    if (!item) return `${line.name} is no longer in the inventory.`;
    if (Number(line.qty) > item.stock) return `Only ${item.stock} of ${item.name} in stock.`;
  }
  if (payment === 'Cash' && changeDue(total, received) < 0) return 'The amount received is less than the total.';
  return '';
}

/** The next invoice number: INV-0001, INV-0002… */
export function nextNumber(invoices, prefix = 'INV-') {
  const last = invoices.reduce((max, inv) => Math.max(max, Number(String(inv.number).replace(/\D/g, '')) || 0), 0);
  return `${prefix}${String(last + 1).padStart(4, '0')}`;
}

/** A saved invoice: everything needed to show, share or return against it later, even if prices change. */
export function makeInvoice({ number, lines, discount, taxName, taxRate, customer, payment, received, at }) {
  const sum = totals(lines, discount, taxRate);
  const paid = payment === 'Cash' ? round(Number(received) || 0) : sum.total;
  return {
    id: number,
    number,
    at,
    customer: { name: customer?.name?.trim() ?? '', phone: customer?.phone?.trim() ?? '', email: customer?.email?.trim() ?? '' },
    lines: lines.map((line) => ({ itemId: line.itemId, name: line.name, price: round(line.price), cost: round(line.cost || 0), qty: whole(line.qty), amount: lineAmount(line) })),
    discount: { type: discount?.type ?? 'percent', value: Math.max(0, Number(discount?.value) || 0), amount: sum.discount },
    taxName: taxName ?? 'Tax',
    taxRate: Math.max(0, Number(taxRate) || 0),
    subtotal: sum.subtotal,
    tax: sum.tax,
    total: sum.total,
    payment,
    received: paid,
    change: payment === 'Cash' ? changeDue(sum.total, paid) : 0,
  };
}

/** Each item's stock after a sale. */
export function applySale(items, lines) {
  return items.map((item) => {
    const sold = lines.filter((line) => line.itemId === item.id).reduce((n, line) => n + whole(line.qty), 0);
    return sold ? { ...item, stock: item.stock - sold } : item;
  });
}

/** How many of an invoice's item have been returned already. */
export function returnedQty(returns, invoiceId, itemId) {
  return returns
    .filter((r) => r.invoiceId === invoiceId)
    .reduce((n, r) => n + r.lines.filter((line) => line.itemId === itemId).reduce((m, line) => m + line.qty, 0), 0);
}

/** An invoice's lines with what was sold, returned already and can still come back. */
export function returnable(invoice, returns) {
  return invoice.lines.map((line) => {
    const returned = returnedQty(returns, invoice.id, line.itemId);
    return { ...line, returned, left: Math.max(0, line.qty - returned) };
  });
}

/** What one unit of a line refunds: its price after the bill's discount, with its tax. */
export function unitRefund(invoice, line) {
  const share = invoice.subtotal > 0 ? (invoice.subtotal - invoice.discount.amount) / invoice.subtotal : 0;
  return round(line.price * share * (1 + invoice.taxRate / 100));
}

/** What stops a return, or ''. wanted is [{ itemId, qty }]: never more than was sold and not yet returned. */
export function returnProblem(invoice, returns, wanted) {
  const asked = wanted.filter((w) => whole(w.qty) > 0);
  if (!asked.length) return 'Choose how many of at least one item come back.';
  const lines = returnable(invoice, returns);
  for (const w of asked) {
    const line = lines.find((l) => l.itemId === w.itemId);
    if (!line) return 'That item is not on this invoice.';
    if (whole(w.qty) > line.left) return `Only ${line.left} of ${line.name} can come back: ${line.qty} sold, ${line.returned} returned already.`;
  }
  return '';
}

/** A return: the lines that came back and the refund. When it brings back the last of the invoice, the refunds add up to its total exactly. */
export function makeReturn({ id, invoice, returns, wanted, method, reason, at }) {
  const lines = invoice.lines
    .map((line) => {
      const qty = whole(wanted.find((w) => w.itemId === line.itemId)?.qty);
      return qty ? { itemId: line.itemId, name: line.name, qty, amount: round(unitRefund(invoice, line) * qty) } : undefined;
    })
    .filter(Boolean);
  let amount = round(lines.reduce((n, line) => n + line.amount, 0));
  const left = returnable(invoice, returns).reduce((n, line) => n + line.left, 0);
  if (left === lines.reduce((n, line) => n + line.qty, 0)) {
    const refunded = returns.filter((r) => r.invoiceId === invoice.id).reduce((n, r) => n + r.amount, 0);
    amount = round(invoice.total - refunded);
  }
  return { id, invoiceId: invoice.id, invoiceNumber: invoice.number, at, lines, amount, method, reason: reason?.trim() ?? '' };
}

/** Each item's stock after a return. */
export function applyReturn(items, lines) {
  return items.map((item) => {
    const back = lines.filter((line) => line.itemId === item.id).reduce((n, line) => n + line.qty, 0);
    return back ? { ...item, stock: item.stock + back } : item;
  });
}
