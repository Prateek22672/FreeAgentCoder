import { DESK } from './config.js';

const currency = new Intl.NumberFormat(DESK.locale, { style: 'currency', currency: DESK.currency });

export const money = (n) => currency.format(Number(n) || 0);

export const when = (iso) => new Date(iso).toLocaleString(DESK.locale, { dateStyle: 'medium', timeStyle: 'short' });

/** A phone number as WhatsApp wants it: digits only, with the country code when a local number was typed. */
export function phoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length === 10 && DESK.countryCode ? DESK.countryCode + digits : digits;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
