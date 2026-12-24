import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { firstTaskSummary, kindRows, parseReport, readStats, recordReport } from '../lib/stats';

/** The 0.7.1 counts (the quality plan, 7 Dec 2026): tasks by kind, a new install's first task, tokens per task. */
const report = (counters: Record<string, unknown>) => ({
    v: 1,
    install: crypto.randomUUID(),
    extension: '0.7.1',
    editor: '1.140.0',
    platform: 'win32',
    days: 1,
    keys: { count: 0, providers: [] },
    counters: { tasks: 2, tasksDone: 1, tasksFailed: 1, ...counters },
});

describe('the task mix and first tasks', () => {
    it('keeps only plain kinds, a well-formed first task and known token bands', () => {
        const parsed = parseReport(
            report({
                byKind: { build: { tasks: 2, done: 1, failed: 1 }, 'Make me an app': { tasks: 1, done: 1, failed: 0 }, fix: { tasks: 1, done: 5, failed: 0 } },
                firstTask: { kind: 'build', outcome: 'failed', cause: 'trial:daily-limit', requests: 80, tokens: 600_000, prompt: 'never kept' },
                tokenBands: { 'over-1m': 1, 'under-100k': 1, huge: 9 },
            }),
        )!;
        expect(parsed.counters.byKind).toEqual({ build: { tasks: 2, done: 1, failed: 1 }, fix: { tasks: 1, done: 1, failed: 0 } });
        expect(parsed.counters.firstTask).toEqual({ kind: 'build', outcome: 'failed', cause: 'trial:daily-limit', requests: 80, tokens: 600_000 });
        expect(parsed.counters.tokenBands).toEqual({ 'under-100k': 1, 'over-1m': 1 });
        // Reports from before 0.7.1 carry none of it.
        const old = parseReport(report({}))!;
        expect(old.counters.firstTask).toBeUndefined();
        expect(old.counters.byKind).toEqual({});
    });

    it('drops a first task that is not one', () => {
        expect(parseReport(report({ firstTask: { kind: 'build', outcome: 'maybe' } }))!.counters.firstTask).toBeUndefined();
        // A finished first task has no cause to report.
        expect(parseReport(report({ firstTask: { kind: 'fix', outcome: 'done', cause: 'unknown', requests: 3, tokens: 9000 } }))!.counters.firstTask).toEqual({ kind: 'fix', outcome: 'done', requests: 3, tokens: 9000 });
    });

    it('reads the period back: first tasks by outcome, cause and kind; kinds most asked first', async () => {
        const before = await readStats();
        await recordReport(parseReport(report({ firstTask: { kind: 'build', outcome: 'failed', cause: 'same-error', requests: 70, tokens: 1_200_000 }, byKind: { build: { tasks: 1, done: 0, failed: 1 } }, tokenBands: { 'over-1m': 1 } }))!);
        await recordReport(parseReport(report({ firstTask: { kind: 'fix', outcome: 'done', requests: 5, tokens: 40_000 }, byKind: { fix: { tasks: 1, done: 1, failed: 0 } }, tokenBands: { 'under-100k': 1 } }))!);
        const after = await readStats();
        expect(after.firstTasks.tasks - before.firstTasks.tasks).toBe(2);
        expect(after.firstTasks.done - before.firstTasks.done).toBe(1);
        expect(after.firstTasks.causes.find((c) => c.cause === 'same-error')!.times).toBeGreaterThanOrEqual(1);
        expect(after.tokenBands.find((b) => b.band === 'over-1m')!.tasks - before.tokenBands.find((b) => b.band === 'over-1m')!.tasks).toBe(1);
        expect(after.byKind.find((k) => k.kind === 'fix')!.done).toBeGreaterThanOrEqual(1);
    });

    it('sums the stored fields into rows', () => {
        expect(kindRows({ 'build:tasks': 3, 'build:done': 1, 'build:failed': 2, 'fix:tasks': 5, 'fix:done': 5, odd: 9 })).toEqual([
            { kind: 'fix', tasks: 5, done: 5, failed: 0 },
            { kind: 'build', tasks: 3, done: 1, failed: 2 },
        ]);
        expect(firstTaskSummary({ tasks: 3, done: 1, failed: 2, 'cause:same-error': 2, 'kind:build': 2, 'kind:fix': 1, 'donekind:fix': 1, requests: 90, tokens: 900_000 })).toMatchObject({
            tasks: 3,
            done: 1,
            failed: 2,
            causes: [{ cause: 'same-error', times: 2 }],
            kinds: [
                { kind: 'build', tasks: 2, done: 0 },
                { kind: 'fix', tasks: 1, done: 1 },
            ],
        });
    });
});
