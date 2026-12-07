import { describe, expect, it } from 'vitest';
import { addDays, adminDay, adminMidnight, adminTime, mondayOf, weekdayDay } from '../lib/adminClock';
import { installWeeks, type InstallMark } from '../lib/installWeeks';

const at = (iso: string) => Date.parse(iso);

describe('the admin clock is India time', () => {
    it('starts the week at Monday 00:00 IST: Sunday 23:59 IST is last week', () => {
        // Sunday 6 Dec 23:59 IST is 18:29 UTC; Monday 7 Dec 00:00 IST is Sunday 18:30 UTC.
        expect(adminDay(at('2026-12-06T18:29:59Z'))).toBe('2026-12-06');
        expect(adminDay(at('2026-12-06T18:30:00Z'))).toBe('2026-12-07');
        expect(mondayOf(adminDay(at('2026-12-06T18:29:59Z')))).toBe('2026-11-30');
        expect(mondayOf(adminDay(at('2026-12-06T18:30:00Z')))).toBe('2026-12-07');
        expect(adminMidnight('2026-12-07')).toBe(at('2026-12-06T18:30:00Z'));
    });

    it('says days and times the way the owner reads them', () => {
        expect(weekdayDay('2026-12-07')).toBe('Mon 7 Dec');
        expect(adminTime(at('2026-12-06T18:42:00Z'))).toBe('Mon 7 Dec, 00:12 IST');
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
        expect(mondayOf('2027-01-03')).toBe('2026-12-28');
    });
});

describe('installs gained each week', () => {
    const mark = (day: string, installs: number, by: InstallMark['by'] = 'timer', minutesAfterMidnight = 5): [string, InstallMark] => [
        day,
        { day, installs, at: by === 'old' ? null : adminMidnight(day) + minutesAfterMidnight * 60_000, by },
    ];

    it('counts this week from Monday 00:00 IST, not the 7 days to now', () => {
        const marks = new Map([mark('2026-11-30', 1500), mark('2026-12-03', 1580), mark('2026-12-07', 1670)]);
        const [thisWeek, lastWeek] = installWeeks(marks, '2026-12-07', 1678, 2);
        expect(thisWeek).toMatchObject({ week: '2026-12-07', gained: 8, startTotal: 1670, endTotal: 1678, exact: true, final: false });
        expect(lastWeek).toMatchObject({ week: '2026-11-30', end: '2026-12-06', gained: 170, startTotal: 1500, endTotal: 1670, exact: true, final: true });
    });

    it('marks a week not taken at midnight as approximate, and says from when', () => {
        const marks = new Map([mark('2026-11-30', 1500, 'old'), mark('2026-12-07', 1660, 'visit', 9 * 60)]);
        const [thisWeek, lastWeek] = installWeeks(marks, '2026-12-07', 1678, 2);
        expect(thisWeek).toMatchObject({ gained: 18, exact: false });
        expect(thisWeek!.from).toMatchObject({ by: 'visit' });
        expect(lastWeek).toMatchObject({ gained: 160, exact: false, final: true });
    });

    it('starts from the first count of the week when Monday has none, and leaves unknown weeks empty', () => {
        const marks = new Map([mark('2026-12-08', 1690, 'visit', 600)]);
        const [thisWeek, lastWeek] = installWeeks(marks, '2026-12-09', 1700, 2);
        expect(thisWeek).toMatchObject({ gained: 10, exact: false, final: false });
        expect(thisWeek!.from!.day).toBe('2026-12-08');
        expect(lastWeek).toMatchObject({ gained: null, final: false });
    });

    it('has no number this week while the Marketplace cannot be reached', () => {
        const [thisWeek] = installWeeks(new Map([mark('2026-12-07', 1670)]), '2026-12-07', undefined, 1);
        expect(thisWeek).toMatchObject({ gained: null, final: false });
    });
});
