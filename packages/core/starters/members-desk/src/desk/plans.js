/**
 * The members desk's rules: how long a plan runs, renewals, who is active, who to remind, check-ins and the money.
 * Plain functions with no React or browser in them, so plans.test.js can prove them with `npm test`. A day is written
 * "2026-12-17", a month "2026-12". A plan is { name, months, price }, or { name, days, price } for one counted in days.
 */

export const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const two = (n) => String(n).padStart(2, '0');

const parts = (text) => String(text).split('-').map(Number);

export const dayKey = (date = new Date()) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** A real day written YYYY-MM-DD (not 2026-02-30). */
export function isDay(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(text ?? ''))) return false;
  const [y, m, d] = parts(text);
  return dayKey(new Date(y, m - 1, d)) === text;
}

export function addDays(day, by) {
  const [y, m, d] = parts(day);
  return dayKey(new Date(y, m - 1, d + by));
}

/** Whole days from one day to another: 1 from today to tomorrow, -1 to yesterday. */
export function daysBetween(from, to) {
  const [a, b, c] = parts(from);
  const [x, y, z] = parts(to);
  return Math.round((Date.UTC(x, y - 1, z) - Date.UTC(a, b - 1, c)) / 86400000);
}

export const monthOf = (day) => String(day).slice(0, 7);

export function addMonths(month, by) {
  const [y, m] = parts(month);
  const date = new Date(y, m - 1 + by, 1);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}`;
}

const lengthOf = (year, monthIndex) => new Date(year, monthIndex + 1, 0).getDate();

/** "17 Dec 2026" in the desk's language. */
export function dayName(day, locale) {
  const [y, m, d] = parts(day);
  return new Date(y, m - 1, d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function monthName(month, locale) {
  const [y, m] = parts(month);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}

/** How long a plan runs, in words: "1 month", "3 months", "1 year", "1 week". */
export function planLength(plan) {
  if (plan.days) return plan.days === 7 ? '1 week' : plan.days === 1 ? '1 day' : `${plan.days} days`;
  if (plan.months % 12 === 0) return plan.months === 12 ? '1 year' : `${plan.months / 12} years`;
  return plan.months === 1 ? '1 month' : `${plan.months} months`;
}

/**
 * The last day a plan covers when it starts on `start`: the day before the same date its months later (1 Jan for a
 * month ends 31 Jan, 15 Jan for three months ends 14 Apr). Where that date does not exist the plan runs to the end of
 * the month before it: 31 Jan for a month ends 28 Feb (29 in a leap year), 31 Mar ends 30 Apr. A plan in days ends
 * that many days later, less one.
 */
export function planEnd(start, plan) {
  if (plan.days) return addDays(start, plan.days - 1);
  const [y, m, d] = parts(start);
  const at = new Date(y, m - 1 + plan.months, 1);
  const next = d <= lengthOf(at.getFullYear(), at.getMonth()) ? new Date(at.getFullYear(), at.getMonth(), d) : new Date(at.getFullYear(), at.getMonth() + 1, 1);
  return addDays(dayKey(next), -1);
}

/** The start of a plan that ends on `end`: its length back from the day after (the sample members are dated by their end). */
export function planStart(end, plan) {
  const next = addDays(end, 1);
  if (plan.days) return addDays(next, -plan.days);
  const [y, m, d] = parts(next);
  const at = new Date(y, m - 1 - plan.months, 1);
  return dayKey(new Date(at.getFullYear(), at.getMonth(), Math.min(d, lengthOf(at.getFullYear(), at.getMonth()))));
}

/** Where a renewal starts: the day after the current plan ends while it still runs (renewing early loses no days), else today. */
export function renewalStart(member, today) {
  return isDay(member.end) && member.end >= today ? addDays(member.end, 1) : today;
}

/**
 * Where a member stands today: not started yet, active, ending within `soon` days (0 is today), or ended.
 * { key: 'upcoming' | 'active' | 'soon' | 'ended', days, label, tone }
 */
export function statusOf(member, today, soon = 7) {
  if (member.joined > today) {
    const days = daysBetween(today, member.joined);
    return { key: 'upcoming', days, label: days === 1 ? 'Starts tomorrow' : `Starts in ${days} days`, tone: 'none' };
  }
  const left = daysBetween(today, member.end);
  if (left < 0) return { key: 'ended', days: -left, label: left === -1 ? 'Ended yesterday' : `Ended ${-left} days ago`, tone: 'bad' };
  if (left <= soon) return { key: 'soon', days: left, label: left === 0 ? 'Ends today' : left === 1 ? 'Ends tomorrow' : `Ends in ${left} days`, tone: 'warn' };
  return { key: 'active', days: left, label: 'Active', tone: 'good' };
}

/** On a plan that day: joined by then and not ended. */
export const isActive = (member, day) => member.joined <= day && member.end >= day;

/** Whose plan ends within `soon` days (today counts), the soonest first. */
export function endingSoon(members, today, soon = 7) {
  return members.filter((m) => statusOf(m, today, soon).key === 'soon').sort((a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name));
}

/** Whose plan has ended, at most `within` days ago, the most recent first. */
export function endedList(members, today, within = 30) {
  return members.filter((m) => m.end < today && daysBetween(m.end, today) <= within).sort((a, b) => b.end.localeCompare(a.end) || a.name.localeCompare(b.name));
}

/** How much of the current plan's time has gone, 0 to 1 (a plan renewed early and not started yet: 0). */
export function used(member, today) {
  const total = daysBetween(member.start, member.end) + 1;
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, (daysBetween(member.start, today) + 1) / total));
}

/** Phone numbers as the same person: the last ten digits. */
const samePhone = (a, b) => {
  const x = String(a ?? '').replace(/\D/g, '').slice(-10);
  return x.length >= 8 && x === String(b ?? '').replace(/\D/g, '').slice(-10);
};

/** What stops a member being saved, or ''. `id` is the member being changed (their own phone is no clash). */
export function memberProblem(raw, plans, members = [], id) {
  if (!String(raw.name ?? '').trim()) return 'Type a name.';
  if (!plans.some((p) => p.name === raw.plan)) return 'Choose a plan.';
  if (!isDay(raw.start)) return 'Choose the day the plan starts.';
  const digits = String(raw.phone ?? '').replace(/\D/g, '');
  if (digits && (digits.length < 8 || digits.length > 15)) return 'Type the phone number in full (8 to 15 digits), or leave it empty.';
  const other = digits && members.find((m) => m.id !== id && samePhone(m.phone, digits));
  if (other) return `${other.name} already has this phone number.`;
  return '';
}

export const checkedIn = (checkins, memberId, day) => checkins.some((c) => c.memberId === memberId && c.day === day);

/** What stops a member checking in today, or '': once a day, and only while their plan runs. `show` writes a day for people. */
export function checkInProblem(member, checkins, today, show = (day) => day) {
  if (!member) return 'That member is no longer in the list.';
  if (checkedIn(checkins, member.id, today)) return `${member.name} is already checked in today.`;
  if (member.joined > today) return `${member.name}'s plan starts on ${show(member.joined)}.`;
  if (member.end < today) return `${member.name}'s plan ended on ${show(member.end)}. Renew it first.`;
  return '';
}

/** The check-ins of one day, the latest first. */
export const checkinsOn = (checkins, day) => checkins.filter((c) => c.day === day).sort((a, b) => String(b.time).localeCompare(String(a.time)));

/** Money taken in a month, counted in the month it was paid; `kind` 'join' or 'renewal' for one sort only. */
export function collected(payments, month, kind) {
  return round(payments.reduce((n, p) => (monthOf(p.day) === month && (!kind || p.kind === kind) ? n + p.amount : n), 0));
}

/** How many are active on each plan, the most taken first; a plan no longer offered is still counted, under its name. */
export function byPlan(members, plans, today) {
  const counts = new Map(plans.map((p) => [p.name, 0]));
  for (const m of members) if (isActive(m, today)) counts.set(m.plan, (counts.get(m.plan) ?? 0) + 1);
  return [...counts].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function renewalProblem(member, plan) {
  if (!member) return 'That member is no longer in the list.';
  if (!plan) return 'Choose a plan.';
  return '';
}

/**
 * A renewal: the member on the chosen plan with the end date moved on, and the payment that records it. The payment
 * keeps what it replaced, so the renewal can be undone.
 */
export function renewal(member, plan, today) {
  const from = renewalStart(member, today);
  const to = planEnd(from, plan);
  return {
    member: { ...member, plan: plan.name, start: from, end: to },
    payment: { memberId: member.id, kind: 'renewal', plan: plan.name, amount: round(plan.price), day: today, from, to, was: { plan: member.plan, start: member.start, end: member.end } },
  };
}

/** What stops a renewal being undone, or '': only while the plan is still the one it set. */
export function undoProblem(member, payment) {
  if (!payment || payment.kind !== 'renewal' || !payment.was) return 'There is no renewal to undo.';
  if (!member) return 'That member is no longer in the list.';
  if (member.end !== payment.to || member.plan !== payment.plan) return `${member.name}'s plan has changed since, so the renewal cannot be undone.`;
  return '';
}

/** A member as they were before a renewal. */
export const beforeRenewal = (member, payment) => ({ ...member, ...payment.was });
