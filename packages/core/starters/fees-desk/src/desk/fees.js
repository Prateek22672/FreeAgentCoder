/**
 * The fee desk's rules: who owes what for which month. Plain functions with no React or browser in them, so
 * fees.test.js can prove them with `npm test`. A month is written "2026-12".
 */

export const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const two = (n) => String(n).padStart(2, '0');

export const monthKey = (date = new Date()) => `${date.getFullYear()}-${two(date.getMonth() + 1)}`;

export function addMonths(month, by) {
  const [year, m] = month.split('-').map(Number);
  return monthKey(new Date(year, m - 1 + by, 1));
}

export const monthName = (month, locale) => {
  const [year, m] = month.split('-').map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
};

/** The fee in force for a month: a raise counts from the month it was made, and the months before keep the old fee. */
export function feeFor(member, month) {
  const before = (member.earlier ?? []).find((e) => month < e.until);
  return before ? before.fee : member.fee;
}

/**
 * The old fees to keep when a fee changes in `month`. A fee put right the day the person was added is only a
 * correction, and nothing is kept.
 */
export function feeHistory(was, fee, month, day) {
  const earlier = was.earlier ?? [];
  if (fee === was.fee || was.added === day || was.joined >= month || earlier.some((e) => e.until === month)) return earlier;
  return [...earlier, { until: month, fee: was.fee }];
}

/** What a member has paid towards one month. */
export function paidFor(payments, memberId, month) {
  return round(payments.reduce((n, p) => (p.memberId === memberId && p.month === month ? n + p.amount : n), 0));
}

/** The months a member still owes, from the month they joined (at most two years back) to the one given. */
export function owedMonths(member, payments, month) {
  const owed = [];
  let at = member.joined > addMonths(month, -23) ? member.joined : addMonths(month, -23);
  while (at <= month) {
    const left = round(feeFor(member, at) - paidFor(payments, member.id, at));
    if (left > 0) owed.push({ month: at, left });
    at = addMonths(at, 1);
  }
  return owed;
}

/** Everyone active who owes something up to this month, the largest amount first. */
export function dueList(members, payments, month) {
  return members
    .filter((member) => member.active)
    .map((member) => {
      const months = owedMonths(member, payments, month);
      return { member, months, total: round(months.reduce((n, x) => n + x.left, 0)) };
    })
    .filter((due) => due.total > 0)
    .sort((a, b) => b.total - a.total || a.member.name.localeCompare(b.member.name));
}

/** One month's figures: what came in for it, what is still to come, and how many have paid. */
export function monthSummary(members, payments, month) {
  const billed = members.filter((member) => member.active && member.joined <= month);
  const left = billed.map((member) => Math.max(0, round(feeFor(member, month) - paidFor(payments, member.id, month))));
  return {
    collected: round(payments.reduce((n, p) => (p.month === month ? n + p.amount : n), 0)),
    due: round(left.reduce((n, x) => n + x, 0)),
    paid: left.filter((x) => x === 0).length,
    owing: left.filter((x) => x > 0).length,
  };
}

/** What stops a payment being recorded, or ''. */
export function paymentProblem(member, payments, month, amount) {
  if (!member) return 'That person is no longer in the list.';
  if (!(Number(amount) > 0)) return 'Type the amount received.';
  const left = round(feeFor(member, month) - paidFor(payments, member.id, month));
  if (left <= 0) return `${member.name} has already paid for that month.`;
  if (Number(amount) > left) return `Only ${left} is due from ${member.name} for that month.`;
  return '';
}
