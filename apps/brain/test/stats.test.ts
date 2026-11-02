import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { fyxSummary, marketTrend, parseReport, readStats, recordReport, type FyxState } from '../lib/stats';
import { store } from '../lib/kv';

const report = (fyx?: unknown) => ({ v: 1, install: '0f1b0c2e-0000-4000-8000-000000000000', extension: '0.6.8', editor: '1.140.0', platform: 'win32', days: 3, keys: { count: 1, providers: ['groq'] }, counters: {}, ...(fyx === undefined ? {} : { fyx }) });

const state = (over: Partial<FyxState> = {}): FyxState => ({
    offered: true, opened: true, clicked: true, installed: true, version: '0.7.0', days: 10, ranDays7: 5, usedDays7: 3, lastSeenDays: 0, widget: true, float: true, floatOpens: 2, asks: 4, voice: 1, showIt: 2, doIt: 1, cardShown: 5, cardUsed: 3, cardClosed: 1, ...over,
});

describe('who counts as active', () => {
    const someone = (install: string, tasks = 0) => {
        const parsed = parseReport({ ...report(), install })!;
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

describe('Fyx on the desktop in the reports', () => {
    it('keeps the Fyx part as days and counts, and drops anything else', () => {
        const parsed = parseReport(report({ offered: true, installed: true, version: 'my build', ranDays7: 99, asks: -3, lastSeenDays: 1, title: 'Inbox - Gmail', todos: ['call the bank'] }))!;
        expect(parsed.fyx).toEqual({ offered: true, opened: false, clicked: false, installed: true, version: '', days: 0, ranDays7: 7, usedDays7: 0, lastSeenDays: 1, widget: false, float: false, floatOpens: 0, asks: 0, voice: 0, showIt: 0, doIt: 0, cardShown: 0, cardUsed: 0, cardClosed: 0 });
        expect(JSON.stringify(parsed)).not.toMatch(/Gmail|bank|my build/);
    });

    it('older reports have no Fyx part, and still count', () => {
        expect(parseReport(report())?.fyx).toBeUndefined();
    });

    it('adds the path up: offered, clicked, installed, running, kept, widget', () => {
        const now = Date.UTC(2026, 10, 20);
        const day = 86_400_000;
        const summary = fyxSummary(
            [
                { fyx: state(), seen: now },
                { fyx: state({ days: 3, widget: false }), seen: now },
                { fyx: state({ lastSeenDays: 1 }), seen: now - 5 * day },
                { fyx: state({ installed: false, clicked: false }), seen: now },
                {},
            ],
            now,
        );
        expect(summary).toMatchObject({ offered: 4, clicked: 3, installed: 3, running7: 3, kept7: 1, widget: 2, asks: 12, showIt: 6, cardShown: 15, cardUsed: 9, cardClosed: 3 });
    });
});
