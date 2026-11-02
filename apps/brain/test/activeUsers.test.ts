import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { marketTrend, parseReport, readStats, recordReport } from '../lib/stats';
import { store } from '../lib/kv';

const report = (install: string) => ({ v: 1, install, extension: '0.6.8', editor: '1.140.0', platform: 'win32', days: 3, keys: { count: 1, providers: ['groq'] }, counters: {} });

describe('who counts as active', () => {
    const someone = (install: string, tasks = 0) => {
        const parsed = parseReport(report(install))!;
        return { ...parsed, counters: { ...parsed.counters, tasks } };
    };
    const iso = (offset: number) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);

    it('counts an install once, whatever its reports, windows or days', async () => {
        const before = (await readStats()).active.week;
        const id = crypto.randomUUID();
        await recordReport(someone(id));
        await recordReport(someone(id));
        await recordReport(someone(id));
        await store.addMember(`pb:active:${iso(3)}`, id, 1000);
        const after = await readStats();
        expect(after.active.week).toBe(before + 1);
        expect(after.active.today).toBeGreaterThanOrEqual(1);
    });

    it('counts everyone in the week, not its busiest day', async () => {
        const before = (await readStats()).active.week;
        await store.addMember(`pb:active:${iso(1)}`, crypto.randomUUID(), 1000);
        await store.addMember(`pb:active:${iso(2)}`, crypto.randomUUID(), 1000);
        await store.addMember(`pb:active:${iso(5)}`, crypto.randomUUID(), 1000);
        expect((await readStats()).active.week).toBe(before + 3);
    });

    it('keeps this week apart from last week', async () => {
        const before = await readStats();
        await store.addMember(`pb:active:${iso(9)}`, crypto.randomUUID(), 1000);
        const after = await readStats();
        expect(after.active.lastWeek).toBe(before.active.lastWeek + 1);
        expect(after.active.week).toBe(before.active.week);
    });

    it('tells opening VS Code from using it', async () => {
        const before = (await readStats()).used.week;
        await recordReport(someone(crypto.randomUUID(), 0));
        expect((await readStats()).used.week).toBe(before);
        await recordReport(someone(crypto.randomUUID(), 2));
        expect((await readStats()).used.week).toBe(before + 1);
    });

    it('keeps the Marketplace count, so a drop can be seen', async () => {
        expect((await marketTrend(900)).week).toBeNull();
        await store.put(`pb:market:${iso(7)}`, '950', 1000);
        expect((await marketTrend(900)).week).toBe(-50);
    });
});
