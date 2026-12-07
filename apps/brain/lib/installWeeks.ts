/**
 * Installs gained each Monday-to-Sunday week (IST), from the Marketplace's running total. Pure, so it can be tested.
 *
 * Microsoft only gives the total so far, so the site keeps one count a day: the first one it sees on each IST day,
 * taken by the timer just after midnight (vercel.json crons, 00:00 IST) or by the first admin visit of the day,
 * whichever comes first. A week's installs are the count at the start of the next Monday (or now, for this week)
 * less the count at the start of its own Monday. Before 7 Dec 2026 the counts were kept at the first admin visit of
 * each UTC day, with no time, so those weeks are close but not exact, and marked so.
 */
import { addDays, adminMidnight, mondayOf } from './adminClock';

export interface InstallMark {
    /** The IST day this count was kept for. */
    day: string;
    installs: number;
    /** When it was taken; null for the counts kept before 7 Dec 2026, whose time was not kept. */
    at: number | null;
    by: 'timer' | 'visit' | 'old';
}

export interface InstallWeek {
    /** Monday, YYYY-MM-DD (IST). */
    week: string;
    end: string;
    /** Installs gained in the week; null when there is no count to start from. */
    gained: number | null;
    /** The total at the start and at the end of the week (or now). */
    startTotal: number | null;
    endTotal: number | null;
    /** When the start and end counts were taken, for the note beside the number. */
    from: InstallMark | null;
    /** Null while the week is running: the end is the total now. */
    to: InstallMark | null;
    /** Both ends were taken within an hour of their Monday's midnight. */
    exact: boolean;
    /** The week is over and both ends are known: the row will not change again. */
    final: boolean;
}

/** Within this long after midnight a count is as good as the midnight one (the timer runs within the hour). */
const EXACT_MS = 60 * 60_000;
/** How far into a week to look for a starting count when its Monday has none. */
const LOOK_AHEAD_DAYS = 2;

const exactFor = (mark: InstallMark, monday: string) => mark.day === monday && mark.at !== null && mark.at - adminMidnight(monday) <= EXACT_MS;

/** The first count kept on or just after a Monday, for the start of its week. */
export function startMark(marks: Map<string, InstallMark>, monday: string): InstallMark | null {
    for (let i = 0; i <= LOOK_AHEAD_DAYS; i++) {
        const mark = marks.get(addDays(monday, i));
        if (mark) return mark;
    }
    return null;
}

/**
 * The last `weeksBack` weeks, newest first. `marks` holds one count per IST day; `nowInstalls` is the total right now
 * (undefined when the Marketplace could not be reached); `today` is the IST day now.
 */
export function installWeeks(marks: Map<string, InstallMark>, today: string, nowInstalls: number | undefined, weeksBack = 12): InstallWeek[] {
    const thisMonday = mondayOf(today);
    return Array.from({ length: weeksBack }, (_, i) => addDays(thisMonday, -7 * i)).map((week) => {
        const running = week === thisMonday;
        const from = startMark(marks, week);
        const to = running ? null : startMark(marks, addDays(week, 7));
        const endTotal = running ? (nowInstalls ?? null) : (to?.installs ?? null);
        const startTotal = from?.installs ?? null;
        const gained = startTotal !== null && endTotal !== null ? endTotal - startTotal : null;
        return {
            week,
            end: addDays(week, 6),
            gained,
            startTotal,
            endTotal,
            from,
            to,
            exact: !!from && exactFor(from, week) && (running || (!!to && exactFor(to, addDays(week, 7)))),
            final: !running && gained !== null,
        };
    });
}
