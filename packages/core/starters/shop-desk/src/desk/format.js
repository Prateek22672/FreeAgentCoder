import { DESK } from './config.js';

const currency = new Intl.NumberFormat(DESK.locale, { style: 'currency', currency: DESK.currency });
const whole = new Intl.NumberFormat(DESK.locale, { style: 'currency', currency: DESK.currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** Whole amounts without the ".00"; the rest with both places. */
export const money = (n) => {
  const value = Math.round((Number(n) || 0) * 100) / 100;
  return (Number.isInteger(value) ? whole : currency).format(value);
};

const compact = new Intl.NumberFormat(DESK.locale, { style: 'currency', currency: DESK.currency, notation: 'compact', maximumFractionDigits: 1 });

/** An amount in few characters, for small places such as a circle: ₹2.5K, $25. */
export const brief = (n) => compact.format(Math.round((Number(n) || 0) * 100) / 100);

export const when = (iso) => new Date(iso).toLocaleString(DESK.locale, { dateStyle: 'medium', timeStyle: 'short' });

/** A phone number as WhatsApp wants it: digits only, with the country code when a local number was typed. */
export function phoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length === 10 && DESK.countryCode ? DESK.countryCode + digits : digits;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** The ways a profit margin can be given (billing.js priceFrom). */
export const MARGIN_TYPES = [
  { id: 'percent', label: '% of selling price' },
  { id: 'markup', label: '% on cost' },
  { id: 'fixed', label: 'Fixed amount' },
];

export const marginText = (m) => (!m ? 'as every item' : m.type === 'fixed' ? `${money(m.value)} an item` : m.type === 'markup' ? `${m.value}% on cost` : `${m.value}% of the price`);
