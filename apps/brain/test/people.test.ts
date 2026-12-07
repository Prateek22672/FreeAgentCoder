import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { addDays, adminDay } from '../lib/adminClock';
import { charge, TRIAL_USERS, TRIAL_USERS_UTC } from '../lib/extTrial';
import { store } from '../lib/kv';
import { readInstalls, readPeople } from '../lib/people';
import { parseReport, recordReport } from '../lib/stats';

const report = (install: string, trialLink: boolean, keys: number) => ({
    v: 1,
    install,
    ...(trialLink ? { trialLink: 1 } : {}),
    extension: '0.7.2',
    editor: '1.140.0',
    platform: 'win32',
    days: 1,
    keys: { count: keys, providers: keys ? ['groq'] : [] },
    counters: { tasks: 2, tasksDone: 1, tasksFailed: 1 },
});

describe('people from the stored lists', () => {
    it('uses the trial UTC list for a day until every answer went on the IST lists, and keeps a finished day as it was', async () => {
        const today = adminDay();
        const a = addDays(today, -5);
        const b = addDays(today, -3);
        // Day a: answered by a Worker still on the old version (no people count): the UTC list is whole, the IST one is not.
        for (const who of ['u1', 'u2', 'u3']) await store.addMember(TRIAL_USERS_UTC(a), who, 1000);
        await store.addMember(TRIAL_USERS(a), 'u1', 1000);
        await store.addCounts(`pb:exttrial:day:${a}`, { requests: 9, people: 2, newInstalls: 1 }, 1000);
        // Day b: every answer of b and the evening before went on the IST lists.
        await store.addMember(TRIAL_USERS(b), 'v1', 1000);
        await store.addMember(TRIAL_USERS(b), 'v2', 1000);
        await store.addMember(TRIAL_USERS_UTC(b), 'other', 1000);
        await store.addCounts(`pb:exttrial:day:${b}`, { requests: 4, people: 4 }, 1000);
        await store.addCounts(`pb:exttrial:day:${addDays(b, -1)}`, { requests: 1, people: 1 }, 1000);

        const first = await readPeople();
        expect(first.days.find((d) => d.day === a)).toMatchObject({ basis: 'utc', people: 3, trialOnly: 3, newPeople: 1 });
        expect(first.days.find((d) => d.day === b)).toMatchObject({ basis: 'ist', people: 2 });
        expect(first.utcUntil! >= a).toBe(true);

        // A finished day is saved as read: a late write to its lists changes nothing.
        await store.addMember(TRIAL_USERS_UTC(a), 'u4', 1000);
        const second = await readPeople();
        expect(second.days.find((d) => d.day === a)!.people).toBe(3);
    });

    it('counts a person on the trial and their own key once, and an older version apart', async () => {
        const before = await readPeople();
        const trialId = crypto.randomUUID();
        const install = crypto.randomUUID();
        // The same person: a trial answer carrying their counts id, and a task on their own key.
        await charge(trialId, 'addr-people', 1_000, 'gemini', 'allowance', 'deep', install);
        await recordReport(parseReport(report(install, true, 1))!);
        // Someone on an older version: can't be matched, shown apart.
        await recordReport(parseReport(report(crypto.randomUUID(), false, 2))!);
        // A trial user who shares counts but has no key of their own is not an own-key person.
        await recordReport(parseReport(report(crypto.randomUUID(), true, 0))!);

        const after = await readPeople();
        const b = before.today;
        const a = after.today!;
        expect(a.both - (b?.both ?? 0)).toBe(1);
        expect(a.unmatched - (b?.unmatched ?? 0)).toBe(1);
        expect(a.people - (b?.people ?? 0)).toBe(2);
        expect(a.newPeople - (b?.newPeople ?? 0)).toBe(2);
        expect(after.thisWeek!.people - (before.thisWeek?.people ?? 0)).toBe(2);
    });

});

describe('installs gained since Monday 00:00 IST', () => {
    it('starts this week from the first count kept on Monday, and keeps last week for good', async () => {
        // Monday 7 Dec 2026, 08:30 IST: the counts kept before this version, at the first admin visit of each day.
        const monday = Date.parse('2026-12-07T03:00:00Z');
        await store.put('pb:market:2026-11-30', '1500', 1000);
        await store.put('pb:market:2026-12-07', '1670', 1000);
        const now = await readInstalls(1678, { now: monday });
        expect(now.thisWeek).toMatchObject({ week: '2026-12-07', gained: 8, exact: false });
        expect(now.lastWeek).toMatchObject({ week: '2026-11-30', gained: 170, exact: false, final: true });

        // The timer just after midnight the next Monday: last week ends there, this week starts there.
        const next = await readInstalls(1750, { now: Date.parse('2026-12-13T18:40:00Z'), by: 'timer' });
        expect(next.thisWeek).toMatchObject({ week: '2026-12-14', gained: 0, exact: true });
        expect(next.lastWeek).toMatchObject({ week: '2026-12-07', gained: 80, final: true });
        // Saved for good: still there after the old counts are gone.
        await store.put('pb:market:2026-11-30', 'gone', 1);
        const later = await readInstalls(1760, { now: Date.parse('2026-12-14T10:00:00Z') });
        expect(later.weeks.find((w) => w.week === '2026-11-30')).toMatchObject({ gained: 170, final: true });
    });
});
