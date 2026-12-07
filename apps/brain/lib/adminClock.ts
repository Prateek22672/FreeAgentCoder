/**
 * The admin's one clock: India time (IST, UTC+5:30, no summer time), the owner's own midnight. Pure, so it can be tested.
 *
 * People counts, their days and Monday-to-Sunday weeks, and the installs gained each week all use it: a day is midnight
 * to midnight IST, and a week starts fresh every Monday 00:00 IST (Sunday 18:30 UTC). The free trial's daily cap is a
 * different thing and keeps its UTC day.
 */

export const ADMIN_OFFSET_MINUTES = 330;
export const ADMIN_ZONE = 'IST';
const OFFSET_MS = ADMIN_OFFSET_MINUTES * 60_000;
const DAY_MS = 86_400_000;

/** The IST day a moment falls on, YYYY-MM-DD. */
export const adminDay = (ms: number = Date.now()): string => new Date(ms + OFFSET_MS).toISOString().slice(0, 10);

/** The moment an IST day begins (its 00:00 IST). */
export const adminMidnight = (day: string): number => Date.parse(`${day}T00:00:00Z`) - OFFSET_MS;

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** The Monday of the week a day is in: weeks run Monday 00:00 to Sunday 23:59:59 IST. */
export function mondayOf(day: string): string {
    const dow = new Date(Date.parse(`${day}T00:00:00Z`)).getUTCDay(); // 0 = Sunday
    return addDays(day, -((dow + 6) % 7));
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 2026-12-07 as "7 Dec". */
export const shortDay = (day: string): string => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
/** 2026-12-07 as "Mon 7 Dec". */
export const weekdayDay = (day: string): string => `${WEEKDAYS[new Date(Date.parse(`${day}T00:00:00Z`)).getUTCDay()]} ${shortDay(day)}`;

/** A moment as IST clock time, "Mon 7 Dec, 00:12 IST". */
export function adminTime(ms: number): string {
    const shifted = new Date(ms + OFFSET_MS).toISOString();
    return `${weekdayDay(shifted.slice(0, 10))}, ${shifted.slice(11, 16)} ${ADMIN_ZONE}`;
}
