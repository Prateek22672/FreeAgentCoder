import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { aggregateOutcomes, aggregateRatings, compareRuns, compareVersions, FEW_TASKS, isVersion, median, notComparableNotes, percent, releaseTrend, scenarioTable, type OutcomeRow, type ReleaseRun, type ReleaseScenario } from '../lib/versionCharts';

const row = (over: Partial<OutcomeRow> = {}): OutcomeRow => ({ extension: '0.6.7', corrected: false, worked: true, steps: 5, tokens: 1000, duration_ms: 60_000, paused: false, ...over });
const rows = (n: number, over: Partial<OutcomeRow> = {}) => Array.from({ length: n }, () => row(over));

describe('the small sums', () => {
    it('takes the median of odd and even lists, and of nothing', () => {
        expect(median([3, 1, 2])).toBe(2);
        expect(median([4, 1, 3, 2])).toBe(2.5);
        expect(median([7])).toBe(7);
        expect(median([])).toBeNull();
        const list = [3, 1, 2];
        median(list);
        expect(list).toEqual([3, 1, 2]);
    });

    it('gives a percentage to one decimal, and none from nothing', () => {
        expect(percent(1, 3)).toBe(33.3);
        expect(percent(0, 5)).toBe(0);
        expect(percent(5, 5)).toBe(100);
        expect(percent(0, 0)).toBeNull();
    });

    it('sorts versions by number, not as text', () => {
        expect(['0.6.10', '0.6.9', '0.6.8-beta', '0.6.8', '1.0.0', '0.7.0'].sort(compareVersions)).toEqual(['0.6.8-beta', '0.6.8', '0.6.9', '0.6.10', '0.7.0', '1.0.0']);
        expect(isVersion('0.6.8')).toBe(true);
        expect(isVersion('0.6.8-beta.1')).toBe(true);
        expect(isVersion('unknown')).toBe(false);
        expect(isVersion('')).toBe(false);
    });
});

describe('real users per version', () => {
    it('lists versions in version order, and leaves out rows with no version', () => {
        const { versions, noVersion } = aggregateOutcomes([row({ extension: '0.6.10' }), row({ extension: '0.6.9' }), row({ extension: 'unknown' }), row({ extension: '' })]);
        expect(versions.map((v) => v.version)).toEqual(['0.6.9', '0.6.10']);
        expect(noVersion).toBe(2);
    });

    it('Output is the share that worked, among finished tasks that said', () => {
        const { versions } = aggregateOutcomes([...rows(3, { worked: true }), ...rows(1, { worked: false }), ...rows(2, { worked: null }), ...rows(5, { worked: false, paused: true })]);
        expect(versions[0]!.output).toEqual({ value: 75, tasks: 4, few: true });
    });

    it('Output is none, not zero, for versions from before it was reported', () => {
        const { versions } = aggregateOutcomes(rows(20, { worked: null }));
        expect(versions[0]!.output).toEqual({ value: null, tasks: 0, few: true });
    });

    it('Clarity is the share not corrected, leaving paused parts out', () => {
        const { versions } = aggregateOutcomes([...rows(9), ...rows(1, { corrected: true }), ...rows(10, { paused: true, corrected: true })]);
        expect(versions[0]!.clarity).toEqual({ value: 90, tasks: 10, few: false });
    });

    it('Performance is the median minutes and steps, and leaves out what was not reported', () => {
        const { versions } = aggregateOutcomes([row({ duration_ms: 60_000, steps: 2 }), row({ duration_ms: 180_000, steps: 4 }), row({ duration_ms: 600_000, steps: 40 }), row({ duration_ms: 0, steps: 0 })]);
        expect(versions[0]!.minutes).toEqual({ value: 3, tasks: 3, few: true });
        expect(versions[0]!.steps).toEqual({ value: 4, tasks: 3, few: true });
    });

    it('Consumption is median tokens, counts a no-model chore as zero, and the share paused', () => {
        const { versions } = aggregateOutcomes([row({ tokens: 0 }), row({ tokens: 100 }), row({ tokens: 5000, paused: true }), row({ tokens: 9000, paused: true })]);
        expect(versions[0]!.tokens).toEqual({ value: 2550, tasks: 4, few: true });
        expect(versions[0]!.paused).toEqual({ value: 50, tasks: 4, few: true });
    });

    it('flags a measure resting on fewer than 10 tasks, on its own count', () => {
        const nine = aggregateOutcomes(rows(FEW_TASKS - 1)).versions[0]!;
        const ten = aggregateOutcomes(rows(FEW_TASKS)).versions[0]!;
        expect(nine.tokens.few).toBe(true);
        expect(ten.tokens.few).toBe(false);
        // Plenty of tasks, but only a few said whether they worked: that one column is still muted.
        const mixed = aggregateOutcomes([...rows(30, { worked: null }), ...rows(3, { worked: true })]).versions[0]!;
        expect(mixed.tokens.few).toBe(false);
        expect(mixed.output.few).toBe(true);
    });
});

describe('testers per version', () => {
    it('averages ratings, in version order, and never makes up a version with none', () => {
        const ratings = aggregateRatings(
            [
                { version: '0.6.8', output: 5, clarity: 4, speed: 3 },
                { version: '0.6.8', output: 4, clarity: 4, speed: 2 },
                { version: '0.6.10', output: 1, clarity: 2, speed: 3 },
            ],
            ['0.6.7', '0.6.8'],
        );
        expect(ratings.map((r) => r.version)).toEqual(['0.6.7', '0.6.8', '0.6.10']);
        expect(ratings[0]).toMatchObject({ tasks: 0, output: { value: null, tasks: 0 } });
        expect(ratings[1]).toMatchObject({ tasks: 2, output: { value: 4.5, tasks: 2, few: true }, clarity: { value: 4 }, speed: { value: 2.5 } });
    });
});

const scenario = (id: string, over: Partial<ReleaseScenario> = {}): ReleaseScenario => ({ id, title: `The ${id} task`, passed: true, tokens: 1000, minutes: 2, steps: 5, pauses: 0, timedOut: false, checks: [{ label: 'It builds', passed: true }], ...over });
const run = (runId: string, version: string, date: string, scenarios: ReleaseScenario[]): ReleaseRun => ({ runId, version, date, scenarios });

describe('the release check', () => {
    const oneOnly = run('a', '0.6.7', '2026-10-29T00:00:00Z', [scenario('zip')]);
    const two = run('b', '0.6.5', '2026-10-24T00:00:00Z', [scenario('zip'), scenario('notes', { passed: false, tokens: 3000 })]);
    const five = (runId: string, date: string) => run(runId, '0.6.8', date, ['zip', 'notes', 'landing', 'portfolio', 'explain'].map((id) => scenario(id)));

    it('leaves runs of one scenario out of the trend, and keeps the latest of each version', () => {
        const trend = releaseTrend([oneOnly, two, five('c', '2026-10-30T00:00:00Z'), five('d', '2026-11-02T00:00:00Z')]);
        expect(trend.map((p) => [p.version, p.runId])).toEqual([
            ['0.6.5', 'b'],
            ['0.6.8', 'd'],
        ]);
    });

    it('adds up a run, and marks one that ran fewer scenarios than the fullest', () => {
        const trend = releaseTrend([two, five('c', '2026-10-30T00:00:00Z')]);
        expect(trend[0]).toMatchObject({ version: '0.6.5', ran: 2, passed: 1, tokens: 4000, minutes: 4, partial: true });
        expect(trend[1]).toMatchObject({ version: '0.6.8', ran: 5, passed: 5, tokens: 5000, minutes: 10, partial: false });
    });

    it('has nothing to draw from no runs', () => {
        expect(releaseTrend([])).toEqual([]);
    });

    it('says which scenarios stop two runs being compared', () => {
        expect(compareRuns(two, five('c', '2026-10-30T00:00:00Z'))).toEqual({
            comparable: false,
            onlyInA: [],
            onlyInB: ['The landing task', 'The portfolio task', 'The explain task'],
            inBoth: ['The zip task', 'The notes task'],
        });
        expect(compareRuns(five('c', '2026-10-30T00:00:00Z'), five('d', '2026-11-02T00:00:00Z')).comparable).toBe(true);
    });

    it('says plainly when neighbouring runs are not comparable, and not when they are', () => {
        const notes = notComparableNotes([two, five('c', '2026-10-30T00:00:00Z'), five('d', '2026-11-02T00:00:00Z')]);
        expect(notes).toHaveLength(1);
        expect(notes[0]).toContain('0.6.5 (b) and 0.6.8 (c) are not comparable');
        expect(notes[0]).toContain('"The landing task"');
        expect(notes[0]).toContain('did not run in 0.6.5');
    });

    it('lays scenarios against runs, with a gap for one that did not run', () => {
        const table = scenarioTable([two, oneOnly]);
        expect(table.map((r) => r.id)).toEqual(['zip', 'notes']);
        expect(table[1]!.cells[0]).toMatchObject({ passed: false });
        expect(table[1]!.cells[1]).toBeNull();
    });
});

describe('lib/releaseHistory.json', () => {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'releaseHistory.json');
    const text = readFileSync(file, 'utf8');
    const history = JSON.parse(text) as { runs: ReleaseRun[] };

    it('holds only what the charts need: no details, paths or transcripts', () => {
        expect(text).not.toMatch(/"detail"|"transcript"|"screenshots"|"approvals"|"models"/);
        expect(text).not.toMatch(/[a-z]:\\\\|\/Users\/|\/home\//i);
        for (const run of history.runs) {
            expect(Object.keys(run).sort()).toEqual(['date', 'runId', 'scenarios', 'version']);
            for (const s of run.scenarios) {
                expect(Object.keys(s).sort()).toEqual(['checks', 'id', 'minutes', 'passed', 'pauses', 'steps', 'timedOut', 'title', 'tokens']);
                for (const check of s.checks) expect(Object.keys(check).sort()).toEqual(['label', 'passed']);
            }
        }
    });

    it('has runs the trend can use', () => {
        expect(history.runs.length).toBeGreaterThan(0);
        expect(releaseTrend(history.runs).length).toBeGreaterThan(0);
    });
});
