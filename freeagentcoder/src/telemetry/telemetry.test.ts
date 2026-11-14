import { describe, expect, it } from 'vitest';
import { reportDue } from './telemetry';

describe('when the anonymous counts are due (for those who share)', () => {
    const at = (iso: string) => Date.parse(iso);

    it('is once a day at least: the first use of a new day (UTC) is counted that day', () => {
        // Reported at 18:00 yesterday, used again at 06:00: 12 hours have not passed, but it is a new day.
        expect(reportDue(at('2026-11-08T18:00:00Z'), at('2026-11-09T06:00:00Z'))).toBe(true);
    });

    it('is not more than every 12 hours within one day', () => {
        expect(reportDue(at('2026-11-09T01:00:00Z'), at('2026-11-09T09:00:00Z'))).toBe(false);
        expect(reportDue(at('2026-11-09T01:00:00Z'), at('2026-11-09T13:00:00Z'))).toBe(true);
    });

    it('is due at once when it has never been sent', () => {
        expect(reportDue(0, at('2026-11-09T06:00:00Z'))).toBe(true);
    });
});
