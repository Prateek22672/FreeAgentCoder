import { DESK } from './config.js';
import { monthName } from './fees.js';
import { money, phoneDigits } from './format.js';

/** The reminder a person is sent: how much, and for which months. */
export function reminderText({ member, months, total }) {
  const named = months.map((x) => monthName(x.month, DESK.locale)).join(', ');
  return `Hello, this is a reminder from ${DESK.name}: the fee of ${money(total)} for ${member.name} (${named}) is due. Thank you.`;
}

/** A WhatsApp link with the reminder typed in. */
export function reminderLink(due) {
  return `https://wa.me/${phoneDigits(due.member.phone)}?text=${encodeURIComponent(reminderText(due))}`;
}
