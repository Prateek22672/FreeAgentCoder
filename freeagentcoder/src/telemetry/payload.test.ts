import { describe, expect, it } from 'vitest';
import { addFailure, addTaskShape, buildReport, emptyCounters, failureCause, fyxReport, localDay, tokenBand, type ReportInput } from './payload';

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
    install: '0f1b0c2e-0000-4000-8000-000000000000',
    extension: '0.3.0',
    editor: '1.137.0',
    platform: 'win32',
    since: Date.UTC(2026, 0, 1),
    now: Date.UTC(2026, 0, 8),
    providers: ['gemini', 'groq'],
    keyCount: 2,
    counters: emptyCounters(),
    ...over,
});

describe('what a report may contain', () => {
    it('counts keys and providers, never a key', () => {
        const report = buildReport(input({ providers: ['Gemini', 'gemini', 'groq'], keyCount: 3 }));
        expect(report.keys).toEqual({ count: 3, providers: ['gemini', 'groq'] });
        expect(JSON.stringify(report)).not.toMatch(/AIza|sk-|gsk_/);
    });

    it('says it sends its install id with trial requests, so one person is counted once', () => {
        expect(buildReport(input()).trialLink).toBe(1);
    });

    it('carries no project, file or prompt text', () => {
        const counters = emptyCounters();
        addFailure(counters, 'gemini:daily-limit');
        const text = JSON.stringify(buildReport(input({ counters })));
        for (const field of Object.keys(JSON.parse(text))) {
            expect(['v', 'install', 'extension', 'editor', 'platform', 'days', 'keys', 'counters', 'trialLink']).toContain(field);
        }
    });

    it('measures the period it covers in days', () => {
        expect(buildReport(input()).days).toBe(7);
        expect(buildReport(input({ since: Date.UTC(2026, 0, 8) })).days).toBe(1);
    });
});

describe('recording why tasks failed', () => {
    it('keeps a short cause and counts repeats', () => {
        const counters = emptyCounters();
        addFailure(counters, 'gemini:daily-limit');
        addFailure(counters, 'gemini:daily-limit');
        expect(counters.failures).toEqual({ 'gemini:daily-limit': 2 });
    });

    it('drops anything that is not a plain cause, so a message can never leak into one', () => {
        const counters = emptyCounters();
        addFailure(counters, 'Error reading C:/Users/me/secret-project/src/app.ts');
        addFailure(counters, 'failed: "let me fix the billing bug"');
        expect(counters.failures).toEqual({});
    });

    it('stops collecting new causes once there are plenty', () => {
        const counters = emptyCounters();
        for (let i = 0; i < 30; i += 1) {
            addFailure(counters, `cause-${i}`);
        }
        expect(Object.keys(counters.failures)).toHaveLength(20);
        addFailure(counters, 'cause-0');
        expect(counters.failures['cause-0']).toBe(2);
    });

    it('names a stop by the agent first, by the provider error only when a provider ended it, and "unknown" last', () => {
        expect(failureCause('error', 'same-error', 'gemini:rate-limit')).toBe('same-error');
        expect(failureCause('error', 'provider:all-failed', 'trial:daily-limit')).toBe('trial:daily-limit');
        expect(failureCause('error', 'provider:all-failed', undefined)).toBe('provider:all-failed');
        expect(failureCause('max_steps', undefined, 'gemini:network')).toBe('max-steps');
        expect(failureCause('error', undefined, 'groq:server')).toBe('groq:server');
        expect(failureCause('error', undefined, undefined)).toBe('unknown');
    });
});

describe('the task mix (the quality plan, 7 Dec 2026)', () => {
    it('counts tasks by kind and how they ended, and by the tokens they used', () => {
        const counters = emptyCounters();
        counters.tasks = 3;
        addTaskShape(counters, { kind: 'build', outcome: 'done', requests: 40, tokens: 850_000 });
        addTaskShape(counters, { kind: 'build', outcome: 'failed', cause: 'same-error', requests: 60, tokens: 1_400_000 });
        addTaskShape(counters, { kind: 'quick', outcome: 'done', requests: 3, tokens: 20_000 });
        expect(counters.byKind).toEqual({ build: { tasks: 2, done: 1, failed: 1 }, quick: { tasks: 1, done: 1, failed: 0 } });
        expect(counters.tokenBands).toEqual({ '600k-1m': 1, 'over-1m': 1, 'under-100k': 1 });
        // Not said to be the first: none is made up.
        expect(counters.firstTask).toBeUndefined();
    });

    it("keeps a new install's first task once, with why it failed", () => {
        const counters = emptyCounters();
        addTaskShape(counters, { kind: 'build', outcome: 'failed', cause: 'trial:daily-limit', requests: 80, tokens: 600_000, first: true });
        addTaskShape(counters, { kind: 'fix', outcome: 'done', requests: 5, tokens: 40_000, first: true });
        expect(counters.firstTask).toEqual({ kind: 'build', outcome: 'failed', cause: 'trial:daily-limit', requests: 80, tokens: 600_000 });
    });

    it('keeps the kind a plain word and drops odd ones, and a finished first task carries no cause', () => {
        const counters = emptyCounters();
        addTaskShape(counters, { kind: 'Build my app!', outcome: 'done', cause: 'unknown', requests: 1, tokens: 1, first: true });
        expect(Object.keys(counters.byKind ?? {})).toEqual(['other']);
        expect(counters.firstTask).toEqual({ kind: 'other', outcome: 'done', requests: 1, tokens: 1 });
        counters.tasks = 1;
        for (let i = 0; i < 30; i += 1) {
            addTaskShape(counters, { kind: `kind${String.fromCharCode(97 + (i % 26))}${i}`.replace(/\d/g, 'x'), outcome: 'done', requests: 1, tokens: 1 });
        }
        expect(Object.keys(counters.byKind ?? {}).length).toBeLessThanOrEqual(20);
        expect(tokenBand(450_000)).toBe('300k-600k');
    });
});

describe('Fyx on the desktop, in the report', () => {
    const now = Date.UTC(2026, 10, 20, 12);
    const day = (ago: number) => localDay(now - ago * 86_400_000);

    it('says nothing where Fyx was never offered and never ran', () => {
        expect(fyxReport(undefined, { offered: false, clicked: false }, now)).toBeUndefined();
        expect(Object.keys(buildReport(input()))).not.toContain('fyx');
    });

    it('counts the offer, then days running and used, from the usage file', () => {
        const usage = {
            version: '0.7.0',
            since: now - 10 * 86_400_000,
            seen: now - 3_600_000,
            widget: true,
            float: true,
            floatOpens: 7,
            exe: 'C:\\Users\\someone\\AppData\\Local\\Programs\\fyx-desktop\\Fyx.exe',
            ran: [day(0), day(1), day(2), day(9)],
            used: [day(1), day(12)],
            asks: 14,
            voice: 3,
            showIt: 2,
            doIt: 1,
            agentShown: 6,
            agentUsed: 4,
            agentClosed: 1,
        };
        expect(fyxReport(usage, { offered: true, clicked: true, opened: true }, now)).toEqual({
            offered: true, opened: true, clicked: true, installed: true, version: '0.7.0', days: 10, ranDays7: 3, usedDays7: 1, lastSeenDays: 0, widget: true, float: true, floatOpens: 7, asks: 14, voice: 3, showIt: 2, doIt: 1, cardShown: 6, cardUsed: 4, cardClosed: 1,
        });
    });

    it('keeps only counts from the file: words, odd values and extra fields are dropped', () => {
        const report = fyxReport({ version: 'my secret build', asks: -4, voice: 'lots', todos: ['call the bank'], title: 'Inbox - Gmail' }, { offered: false, clicked: false }, now)!;
        expect(report.version).toBe('');
        expect(report.asks).toBe(0);
        expect(report.voice).toBe(0);
        const text = JSON.stringify(buildReport(input({ fyx: report })));
        expect(text).not.toMatch(/bank|Gmail|secret/);
    });

    it('offered but never installed is still worth knowing', () => {
        expect(fyxReport(undefined, { offered: true, clicked: false }, now)).toMatchObject({ offered: true, clicked: false, installed: false, ranDays7: 0, lastSeenDays: 400 });
    });
});
