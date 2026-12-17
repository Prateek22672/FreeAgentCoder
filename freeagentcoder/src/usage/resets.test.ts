import { describe, expect, it } from 'vitest';
import { dailyResetAt, nextMidnightIn } from './resets';

describe('when a spent daily quota comes back', () => {
    it('is midnight Pacific for Gemini, in winter and in summer', () => {
        // 16 Dec 2026, 17:30 IST = 12:00 UTC = 04:00 PST: back at 08:00 UTC on 17 Dec.
        expect(new Date(dailyResetAt('gemini', Date.UTC(2026, 11, 16, 12, 0))).toISOString()).toBe('2026-12-17T08:00:00.000Z');
        // In July Pacific time is UTC-7: back at 07:00 UTC.
        expect(new Date(dailyResetAt('gemini', Date.UTC(2026, 6, 10, 20, 0))).toISOString()).toBe('2026-07-11T07:00:00.000Z');
        // Just before midnight there, it is minutes away, not a day.
        expect(new Date(nextMidnightIn('America/Los_Angeles', Date.UTC(2026, 11, 17, 7, 55))).toISOString()).toBe('2026-12-17T08:00:00.000Z');
    });

    it('crosses the clock change on the right offset', () => {
        // 8 Mar 2026 is the US spring change: midnight on 9 Mar is already PDT (UTC-7).
        expect(new Date(nextMidnightIn('America/Los_Angeles', Date.UTC(2026, 2, 8, 20, 0))).toISOString()).toBe('2026-03-09T07:00:00.000Z');
    });

    it('takes the provider’s own wait for the others, or three hours, and never more than a day', () => {
        const now = Date.UTC(2026, 11, 16, 12, 0);
        expect(dailyResetAt('openrouter', now, 5 * 3_600_000)).toBe(now + 5 * 3_600_000);
        expect(dailyResetAt('nvidia', now)).toBe(now + 3 * 3_600_000);
        // A "retry in 17s" on a daily limit is no reset time.
        expect(dailyResetAt('groq', now, 17_000)).toBe(now + 3 * 3_600_000);
        expect(dailyResetAt('groq', now, 9 * 86_400_000)).toBe(now + 26 * 3_600_000);
    });
});
