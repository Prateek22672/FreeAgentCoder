import { DESK } from './config.js';
import { dayName, statusOf } from './plans.js';
import { money, phoneDigits } from './format.js';

const firstName = (name) => String(name).trim().split(/\s+/)[0] || name;

/** The reminder a member is sent: their plan, the day it ends or ended, and what renewing it costs. */
export function reminderText(member, today) {
  const plan = DESK.plans.find((p) => p.name === member.plan);
  const ends = dayName(member.end, DESK.locale);
  const status = statusOf(member, today, DESK.remindDays);
  const when = status.key === 'ended' ? `ended on ${ends}` : status.days === 0 ? `ends today, ${ends}` : status.days === 1 ? `ends tomorrow, ${ends}` : `ends on ${ends}`;
  const cost = plan ? ` Renewing the ${plan.name} plan is ${money(plan.price)}.` : '';
  return `Hello ${firstName(member.name)}, this is ${DESK.name}. Your ${member.plan} plan ${when}.${cost} Reply here or renew at the front desk. Thank you.`;
}

/** A WhatsApp link with the reminder typed in. */
export function reminderLink(member, today) {
  return `https://wa.me/${phoneDigits(member.phone)}?text=${encodeURIComponent(reminderText(member, today))}`;
}
