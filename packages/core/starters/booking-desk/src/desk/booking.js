/**
 * The booking desk's rules: days, times that clash, and the figures. Plain functions with no React or browser in them,
 * so booking.test.js can prove them with `npm test`. A day is written "2026-12-16", a time "14:30".
 */

const two = (n) => String(n).padStart(2, '0');

export const dayKey = (date = new Date()) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export function addDays(day, by) {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by));
}

export const minutesOf = (time) => {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + (m || 0);
};

export const timeOf = (minutes) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;

/** The bookings that take up the same time as this one (cancelled ones do not). */
export function overlapping(bookings, { date, time, minutes }, id) {
  const from = minutesOf(time);
  return bookings.filter((b) => b.id !== id && b.status !== 'cancelled' && b.date === date && minutesOf(b.time) < from + minutes && from < minutesOf(b.time) + b.minutes);
}

/**
 * What stops a booking being saved, or ''. capacity is how many can be served at once; open and close are the day's
 * hours. A booking moved or new cannot be on a day gone by. `now` is given for a customer booking, who cannot pick an
 * hour already past (the desk can, to note someone who walked in).
 */
export function bookingProblem(bookings, booking, { capacity = 1, open, close, today = dayKey(), now }, id) {
  if (!String(booking.name ?? '').trim()) return 'Type a name.';
  if (!booking.serviceId) return 'Choose a service.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(booking.date ?? '')) return 'Choose the day.';
  if (!/^\d{2}:\d{2}$/.test(booking.time ?? '')) return 'Choose the time.';
  const was = bookings.find((b) => b.id === id);
  if (booking.date < today && was?.date !== booking.date) return 'That day has gone by. Choose today or later.';
  if (now && booking.date === today && booking.time < now) return 'That time has gone by today. Choose a later one.';
  const from = minutesOf(booking.time);
  if (open && close && (from < minutesOf(open) || from + booking.minutes > minutesOf(close))) return `Choose a time between ${open} and ${close}: this takes ${booking.minutes} minutes.`;
  if (overlapping(bookings, booking, id).length >= capacity) return `${booking.time} is already taken. Choose another time.`;
  return '';
}

/** One day's bookings in the order they happen, cancelled ones left out. */
export const agenda = (bookings, day) => bookings.filter((b) => b.date === day && b.status !== 'cancelled').sort((a, b) => a.time.localeCompare(b.time));

/** A day's figures: how many, how many are done, what they are worth and what has been earned. */
export function daySummary(bookings, day) {
  const list = agenda(bookings, day);
  const sum = (some) => some.reduce((n, b) => n + b.price, 0);
  const done = list.filter((b) => b.status === 'done');
  return { count: list.length, done: done.length, expected: sum(list), earned: sum(done) };
}

/** Everyone who has booked, by phone number (else name): visits made, money spent and the latest day. */
export function customers(bookings) {
  const found = new Map();
  for (const b of bookings) {
    if (b.status === 'cancelled') continue;
    const key = b.phone.replace(/\D/g, '') || b.name.trim().toLowerCase();
    const c = found.get(key) ?? { key, name: b.name, phone: b.phone, extra: b.extra, bookings: 0, visits: 0, spent: 0, last: '' };
    c.bookings += 1;
    if (b.status === 'done') {
      c.visits += 1;
      c.spent += b.price;
    }
    if (b.date > c.last) Object.assign(c, { last: b.date, name: b.name, extra: b.extra });
    found.set(key, c);
  }
  return [...found.values()].sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
}
