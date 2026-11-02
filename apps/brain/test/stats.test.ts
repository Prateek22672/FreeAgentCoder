import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { fyxSummary, parseReport, type FyxState } from '../lib/stats';

const report = (fyx?: unknown) => ({ v: 1, install: '0f1b0c2e-0000-4000-8000-000000000000', extension: '0.6.8', editor: '1.140.0', platform: 'win32', days: 3, keys: { count: 1, providers: ['groq'] }, counters: {}, ...(fyx === undefined ? {} : { fyx }) });

const state = (over: Partial<FyxState> = {}): FyxState => ({
    offered: true, opened: true, clicked: true, installed: true, version: '0.7.0', days: 10, ranDays7: 5, usedDays7: 3, lastSeenDays: 0, widget: true, float: true, floatOpens: 2, asks: 4, voice: 1, showIt: 2, doIt: 1, cardShown: 5, cardUsed: 3, cardClosed: 1, ...over,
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
