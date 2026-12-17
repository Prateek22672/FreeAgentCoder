/**
 * When a key's spent daily quota comes back. A model whose day is used up is set aside until then and the time is
 * kept across restarts (the owner, 16 Dec: every run started by trying five spent Gemini models one after another,
 * the last one a 44 s wait, before a model that could answer took over).
 *
 * Gemini's free requests-per-day reset at midnight Pacific time. For the others the provider's own wait is used when
 * it gives one, or three hours, as the router has always parked a day's limit.
 */

const FALLBACK_MS = 3 * 3_600_000;
/** A provider's own "try again in" that is longer than this is not believed: a day at most. */
const LONGEST_MS = 26 * 3_600_000;

export function dailyResetAt(provider: string, now: number, retryAfterMs?: number): number {
    if (provider === 'gemini') {
        return nextMidnightIn('America/Los_Angeles', now);
    }
    const wait = retryAfterMs && retryAfterMs > 60_000 ? Math.min(retryAfterMs, LONGEST_MS) : FALLBACK_MS;
    return now + wait;
}

/** The next midnight in a time zone, as a UTC time: the zone's offset is read for that very midnight, so DST is right. */
export function nextMidnightIn(timeZone: string, now: number): number {
    const today = partsIn(timeZone, now);
    // Midnight that starts tomorrow there, first guessed with today's offset, then with the offset that midnight has.
    const wall = Date.UTC(today.year, today.month - 1, today.day + 1);
    let at = wall - offsetMs(timeZone, now);
    at = wall - offsetMs(timeZone, at);
    return at > now ? at : at + 86_400_000;
}

function partsIn(timeZone: string, at: number): { year: number; month: number; day: number } {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(at));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    return { year: get('year'), month: get('month'), day: get('day') };
}

/** How far the zone's clock is ahead of UTC at a moment (negative west of Greenwich). */
function offsetMs(timeZone: string, at: number): number {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(at));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return asUtc - Math.floor(at / 1000) * 1000;
}
