import { describe, expect, it } from 'vitest';
import { addDays, countActivity, countDays, countSpan, countWeeks, linksFrom, mondayOf, type DayRaw } from '../lib/peopleCount';

const day = (d: string, parts: Partial<DayRaw> = {}): DayRaw => ({ day: d, trial: [], trialNew: [], own: [], ownNew: [], ownOld: [], tasks: 0, done: 0, failed: 0, ...parts });

describe('people counted once', () => {
    it('splits trial only, own keys only and both', () => {
        // t1 trial only; i2 own keys only; t3 is install i3 on the trial and on own keys the same day.
        const links = linksFrom(['t3|i3']);
        const [d] = countDays([day('2026-12-02', { trial: ['t1', 't3'], own: ['i2', 'i3'], ownNew: ['i2'], trialNew: ['t1', 't3'] })], links);
        expect(d).toMatchObject({ people: 3, trialOnly: 1, ownOnly: 1, both: 1, newPeople: 3, unmatched: 0, ownTracked: true });
    });

    it('shows an older version it cannot match apart, never guessing', () => {
        const [d] = countDays([day('2026-12-02', { trial: ['t1'], own: ['i9'], ownOld: ['i9'] })], new Map());
        expect(d).toMatchObject({ people: 2, trialOnly: 1, ownOnly: 1, both: 0, unmatched: 1 });
    });

    it('counts the same person on two days once a week, and new only on their first day', () => {
        const links = linksFrom(['t1|i1']);
        const days = [
            day('2026-12-01', { trial: ['t1'], trialNew: ['t1'] }),
            // The next day on their own key: the same person, not new again.
            day('2026-12-02', { own: ['i1'], ownNew: ['i1'] }),
        ];
        const [second, first] = countDays(days, links);
        expect(first).toMatchObject({ people: 1, trialOnly: 1, newPeople: 1 });
        expect(second).toMatchObject({ people: 1, ownOnly: 1, newPeople: 0 });
        const [week] = countWeeks(days, links, '2026-12-03');
        // Across the week they used both, and count once.
        expect(week).toMatchObject({ week: '2026-11-30', people: 1, both: 1, trialOnly: 0, ownOnly: 0, newPeople: 1, cameBack1: 1, cameBack7: 1, final: false });
    });

    it('starts the week on Monday: Sunday is last week', () => {
        expect(mondayOf('2026-12-06')).toBe('2026-11-30'); // Sunday
        expect(mondayOf('2026-12-07')).toBe('2026-12-07'); // Monday
        const weeks = countWeeks([day('2026-12-06', { trial: ['a'], trialNew: ['a'] }), day('2026-12-07', { trial: ['b'], trialNew: ['b'] })], new Map(), '2026-12-07');
        expect(weeks.map((w) => [w.week, w.end, w.people])).toEqual([
            ['2026-12-07', '2026-12-13', 1],
            ['2026-11-30', '2026-12-06', 1],
        ]);
    });

    it('keeps a week that spans a month end whole', () => {
        // Monday 29 Dec 2025 to Sunday 4 Jan 2026 spans a month and a year end.
        expect(mondayOf('2026-01-04')).toBe('2025-12-29');
        const days = [day('2025-12-30', { trial: ['a'], trialNew: ['a'] }), day('2026-01-02', { trial: ['a', 'b'], trialNew: ['b'] }), day('2026-01-03', { trial: ['b'] })];
        const [week] = countWeeks(days, new Map(), '2026-01-20');
        expect(week).toMatchObject({ week: '2025-12-29', end: '2026-01-04', people: 2, newPeople: 2, cameBack1: 1, cameBack7: 2, final: true, days: 3, cameBackTracked: true });
        expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
    });

    it('does not count someone new who used the trial before the days read', () => {
        const links = linksFrom(['t1|i1']);
        const [d] = countDays([day('2026-12-02', { own: ['i1'], ownNew: ['i1'] })], links, new Set(['t1']));
        expect(d!.newPeople).toBe(0);
    });

    it('leaves own-key and new columns unknown before those counts began', () => {
        const days = [day('2026-12-01', { trial: ['a'], basis: 'utc' }), day('2026-12-03', { trial: ['b'], trialNew: ['b'], own: ['i1'] })];
        const [later, earlier] = countDays(days, new Map());
        expect(earlier).toMatchObject({ ownTracked: false, newTracked: false });
        expect(later).toMatchObject({ ownTracked: true, newTracked: true });
    });

    it('takes a day from the trial UTC list with new people as a number only, and says so', () => {
        const days = [
            day('2026-12-05', { trial: ['a', 'b', 'c'], basis: 'utc', newCount: 2 }),
            day('2026-12-06', { trial: ['a'], basis: 'utc', newCount: 0 }),
            day('2026-12-07', { trial: ['a', 'd'], trialNew: ['d'] }),
        ];
        const [mon, sun] = countDays(days, new Map());
        expect(sun).toMatchObject({ basis: 'utc', people: 1, newPeople: 0, newTracked: true });
        expect(mon).toMatchObject({ basis: 'ist', people: 2, newPeople: 1 });
        const [thisWeek, lastWeek] = countWeeks(days, new Map(), '2026-12-07');
        expect(lastWeek).toMatchObject({ week: '2026-11-30', basis: 'utc', people: 3, newPeople: 2, cameBackTracked: false, final: true });
        expect(thisWeek).toMatchObject({ week: '2026-12-07', basis: 'ist', people: 2, final: false });
    });

    it('compares this week with last week up to the same day', () => {
        const days = [day('2026-11-30', { trial: ['a'] }), day('2026-12-02', { trial: ['b'] }), day('2026-12-07', { trial: ['a'] })];
        expect(countSpan(days, new Map(), '2026-11-30', '2026-11-30').people).toBe(1);
        expect(countSpan(days, new Map(), '2026-11-30', '2026-12-06').people).toBe(2);
    });

    it('counts how many different days each person came, and the regulars, each once', () => {
        const links = linksFrom(['t1|i1']);
        const days = [
            day('2026-12-01', { trial: ['t1', 't2'] }),
            day('2026-12-02', { own: ['i1'] }), // t1 again, on their own key
            day('2026-12-03', { trial: ['t1', 't3'] }),
            day('2026-12-04', { trial: ['t2'] }),
        ];
        const month = countActivity(days, links, '2026-12-01', '2026-12-30');
        expect(month).toMatchObject({ people: 3, regular: 1, both: 1, trialOnly: 2, ownOnly: 0 });
        expect(month.byDays).toEqual({ one: 1, two: 1, threeToSix: 1, sevenToFourteen: 0, fifteenPlus: 0 });
        // A day outside the window does not count.
        expect(countActivity(days, links, '2026-12-02', '2026-12-30').regular).toBe(0);
    });
});
