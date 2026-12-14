import { describe, expect, it } from 'vitest';
import { compareScores, fairness, gateMarkdown, gateScenarios, median, scoreReports, scoreRun, scoreTask, strictChecks, verdict } from './gate';
import type { ReleaseReport, ScenarioReport } from './report';
import { SCENARIOS } from './scenarios';

const scenario = (id: string, extra: Partial<ScenarioReport> = {}): ScenarioReport => ({
    id,
    title: id,
    passed: true,
    checks: [],
    turns: 1,
    approvals: [],
    timedOut: false,
    screenshots: [],
    tokens: 300_000,
    minutes: 9,
    steps: 25,
    requests: 25,
    pauses: 0,
    models: ['Gemini · flash'],
    ...extra,
});

const report = (runId: string, scenarios: ScenarioReport[]): ReleaseReport => ({
    runId,
    version: '0.7.1',
    startedAt: `${runId}:00Z`,
    finishedAt: `${runId}:30Z`,
    scenarios,
    changes: [],
    notes: [],
});

const KEY_OUT = "> note: Gemini · gemini-2.5-flash (Agentic CLI) has used today's free requests, so the next model carries on, then the free trial if every one runs out.";
const SWITCH = '> note: nvidia:x (Agentic CLI) failed (rate limit); switching to nvidia:y (Agentic CLI).';
const WAIT = '> note: nvidia:x (Agentic CLI) hit its per-minute limit; waiting 20s on it rather than switching models…';

describe('the quality gate', () => {
    it('names its eight tasks, every one a real scenario, and rotates the front-end app', () => {
        const ids = gateScenarios({ 'pet-salon': '2026-11-30T15:30', 'tuition-fees': '2026-11-29T20:22' });
        expect(ids).toHaveLength(8);
        expect(ids[0]).toBe('tuition-fees');
        expect(gateScenarios({ 'pet-salon': '2026-11-01', 'tuition-fees': '2026-11-29' })[0]).toBe('pet-salon');
        for (const id of ids) {
            expect(SCENARIOS.some((s) => s.id === id)).toBe(true);
        }
    });

    it('calls a run unfair when a key ran out, the trial carried it, or busy models made it wait more than ten times', () => {
        expect(fairness('## Prompt 1\n> note: Method: Building\n' + SWITCH).fair).toBe(true);
        expect(fairness(KEY_OUT).reasons[0]).toMatch(/ran out of today's requests/);
        expect(fairness('> note: a (Agentic CLI) failed (rate limit); switching to trial:deep (FreeAgentCoder free trial (backup)).').fair).toBe(false);
        const busy = fairness([...Array(6).fill(SWITCH), ...Array(5).fill(WAIT)].join('\n'));
        expect(busy).toMatchObject({ fair: false, switches: 6, waits: 5 });
        expect(fairness([...Array(5).fill(SWITCH), ...Array(5).fill(WAIT)].join('\n')).fair).toBe(true);
    });

    it('fails the look, the page, made-up facts and wiring even where the scenario only warns, and leaves out its limits', () => {
        const checks = [
            { label: 'Looks made for it: no emoji, not stock slate and blue', passed: false, warn: true },
            { label: 'Builds', passed: true },
            { label: 'Aim: within 600K tokens and 15 minutes', passed: false, warn: true },
            { label: 'Within 1M tokens, 25 minutes, two pauses', passed: false },
        ];
        expect(strictChecks('pet-salon', checks).map((c) => c.label)).toEqual(['Looks made for it: no emoji, not stock slate and blue', 'Builds']);
        // A process check that only warns (which tool it used) stays out.
        expect(strictChecks('fullstack', [{ label: 'Checked with diagnose', passed: false, warn: true }])).toEqual([]);
    });

    it('scores a run on its own budget: what failed and what went over', () => {
        const run = scoreRun('r1', '0.7.0', scenario('pet-salon', { requests: 72, tokens: 1_391_950, minutes: 8.1, pauses: 1, checks: [{ label: 'Builds', passed: false }] }), '')!;
        expect(run.works).toBe(false);
        expect(run.failed).toEqual(['Builds']);
        expect(run.over).toEqual(['72 requests (gate 30)', '1.39M tokens (gate 450K)', '1 pause (gate 0)']);
        // Not a gate task, or never ran: no score.
        expect(scoreRun('r1', '0.7.0', scenario('portfolio'), '')).toBeUndefined();
        expect(scoreRun('r1', '0.7.0', scenario('fullstack', { steps: 0, tokens: 0, error: 'no window' }), '')).toBeUndefined();
    });

    it('needs a build to work in most fair runs and a small task in every one, with medians in budget', () => {
        const run = (id: string, works: boolean, tokens = 300_000) => scoreRun('r', 'v', scenario(id, { tokens, checks: [{ label: 'Builds', passed: works }] }), '')!;
        expect(scoreTask('fullstack', [run('fullstack', true), run('fullstack', true), run('fullstack', false)]).meets).toBe(true);
        expect(scoreTask('fullstack', [run('fullstack', true), run('fullstack', false)]).misses[0]).toMatch(/works in 1 of 2/);
        const small = (works: boolean) => scoreRun('r', 'v', scenario('fix-test', { tokens: 40_000, requests: 6, minutes: 1, checks: [{ label: 'x', passed: works }] }), '')!;
        expect(scoreTask('fix-test', [small(true), small(true)]).meets).toBe(true);
        expect(scoreTask('fix-test', [small(true), small(false)]).meets).toBe(false);
        expect(scoreTask('fullstack', [run('fullstack', true, 900_000)]).misses).toEqual(['900K tokens (gate 450K)']);
    });

    it('counts only fair runs, and says so when there is none', () => {
        const fair = scoreRun('a', 'v', scenario('landing', { tokens: 200_000 }), '')!;
        const unfair = scoreRun('b', 'v', scenario('landing', { tokens: 2_000_000 }), KEY_OUT)!;
        const score = scoreTask('landing', [fair, unfair]);
        expect(score.medians.tokens).toBe(200_000);
        expect(score.unfair).toHaveLength(1);
        expect(scoreTask('landing', [unfair]).misses).toEqual(['no fair run']);
    });

    it('takes medians', () => {
        expect(median([3, 1, 2])).toBe(2);
        expect(median([1, 2, 3, 4])).toBe(2.5);
        expect(median([])).toBe(0);
    });

    it('is releasable only when every task has a fair run and none got worse than the baseline', () => {
        const before = scoreReports([{ report: report('2026-12-08T20-50', [scenario('fullstack', { tokens: 850_000, requests: 43 }), scenario('fix-test', { tokens: 42_000, requests: 6, minutes: 1 })]), transcripts: {} }]);
        const better = scoreReports([{ report: report('2026-12-09T20-00', [scenario('fullstack', { tokens: 500_000, requests: 31 }), scenario('fix-test', { tokens: 44_000, requests: 6, minutes: 1 })]), transcripts: {} }]);
        const comparisons = compareScores(better, before);
        expect(comparisons.find((c) => c.id === 'fullstack')?.better).toEqual(['500K tokens, was 850K', '31 requests, was 43']);
        // 42K to 44K is noise, not a change.
        expect(comparisons.find((c) => c.id === 'fix-test')).toEqual({ id: 'fix-test', worse: [], better: [] });
        expect(verdict(better, comparisons, true).releasable).toBe(true);
        const worse = compareScores(before, better);
        expect(verdict(before, worse, true)).toMatchObject({ releasable: false, reasons: ['worse than the baseline: fullstack'] });
        expect(verdict(better, [], false).reasons).toEqual(['no baseline to compare with']);
    });

    it('writes one scoreboard with what each task misses and the unfair runs', () => {
        const now = scoreReports([
            {
                report: report('2026-12-08T20-50', [scenario('fullstack', { tokens: 853_755, requests: 43, minutes: 9.3 }), scenario('pet-salon', { tokens: 1_391_950, requests: 72 })]),
                transcripts: { 'pet-salon': KEY_OUT },
            },
        ]);
        const text = gateMarkdown({ now, nowRuns: ['2026-12-08T20-50'] });
        expect(text).toContain('0 of 2 gate tasks meet the gate');
        expect(text).toContain('This is a baseline');
        expect(text).toContain('| fullstack | build | 1 | 1/1 | 43 | 854K | 9.3 | 0 | 0 | no |');
        expect(text).toContain('- **fullstack:** 43 requests (gate 30); 854K tokens (gate 450K)');
        expect(text).toContain("- pet-salon (2026-12-08T20-50): a key ran out of today's requests (1×)");
    });
});
