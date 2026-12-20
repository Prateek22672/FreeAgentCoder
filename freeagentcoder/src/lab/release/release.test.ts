import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LabTurn } from '../recorder';
import { grade, limitProblems, lostStyles, promptTurns, totals, zipProblems } from './grade';
import { CONTINUE_PROMPT, sameFolder, type ReleaseResult } from './job';
import { compareReports, compareVersions, exitCode, pickBaseline, reportMarkdown, scenarioPassed, type ReleaseReport, type ScenarioReport } from './report';
import { folderSeed, SCENARIOS, type Scenario } from './scenarios';

const turn = (prompt: string, extra: Partial<LabTurn> = {}): LabTurn => ({
    prompt,
    reason: 'completed',
    durationMs: 60_000,
    tokens: 10_000,
    steps: 5,
    requests: 5,
    models: ['Groq · qwen'],
    filesChanged: [],
    usedFyx: false,
    ...extra,
});

describe('the release check scenarios', () => {
    it('are unique, and every grader that names a prompt names one the scenario sends', () => {
        expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
        for (const scenario of SCENARIOS) {
            for (const grader of scenario.graders) {
                if (grader.type === 'fyx' || grader.type === 'quiet' || grader.type === 'says') {
                    expect(grader.prompt).toBeLessThan(scenario.prompts.length);
                }
                if (grader.type === 'unchanged') {
                    expect(scenario.seed?.[grader.path]).toBeDefined();
                }
            }
        }
    });
});

describe('grading the turns', () => {
    it('groups each prompt with the Continue turns after it, and adds up what they used', () => {
        const turns = [
            turn('build it', { reason: 'budget', tokens: 300_000, durationMs: 9 * 60_000 }),
            turn(CONTINUE_PROMPT, { tokens: 100_000, durationMs: 3 * 60_000, models: ['Groq · qwen', 'Cerebras · gpt-oss'] }),
            turn('can you run again', { tokens: 0, usedFyx: true, models: [] }),
        ];
        expect(promptTurns(turns).map((group) => group.length)).toEqual([2, 1]);
        const sum = totals(turns);
        expect(sum).toMatchObject({ tokens: 400_000, minutes: 13, pauses: 1, models: ['Groq · qwen', 'Cerebras · gpt-oss'] });
        expect(limitProblems(sum, { tokens: 600_000, minutes: 25, pauses: 1 })).toEqual([]);
        expect(limitProblems(sum, { tokens: 150_000, minutes: 6, pauses: 0 })).toEqual(['400K tokens (limit 150K)', '13 minutes (limit 6)', '1 pause for Continue (limit 0)']);
    });

    it('knows a zip that opens to the project from the ones that went wrong in 0.6.4', () => {
        expect(zipProblems(['new2/', 'new2/package.json', 'new2/src/App.tsx', 'new2/server/.env.example'], 'new2')).toEqual([]);
        // tar "." stored ./client/…, which Windows shows as an empty archive; and it carried secrets, modules and older zips.
        expect(zipProblems(['./client/package.json', './server/.env', './node_modules/a/index.js', './new2.zip'], 'new2')).toEqual([
            '4 entries are not inside one "new2" folder (./client/package.json)',
            'it carries node_modules (./node_modules/a/index.js)',
            'it carries a secrets file (./server/.env)',
            'it carries another zip (./new2.zip)',
            "the project's package.json or index.html is not in it",
        ]);
        expect(zipProblems([], 'new2')).toEqual(['the zip is empty']);
    });

    it('finds classes the pages still use and fonts a restyle took away, and nothing else', () => {
        const before = {
            'src/index.css': '@font-face { font-family: "Fernhill Sans"; src: url(f.woff2); }\n.eyebrow { letter-spacing: .2em } .card-ink { color: red } .old { color: blue }',
            'src/App.jsx': 'export default () => <p className="eyebrow">Hi</p>;',
            'public/logo.png': 'base64:AAAA',
        };
        // .old is no longer used and may go; .card-ink is built at run time (card-${tone}) and has to stay.
        const after = {
            'src/index.css': '.fresh { color: green }',
            'src/App.jsx': 'export default ({ tone }) => <p className={`eyebrow card-${tone}`}>Hi</p>;',
        };
        expect(lostStyles(before, after)).toMatchObject({ classes: ['eyebrow', 'card-ink'], fonts: ['Fernhill Sans'] });
        expect(lostStyles(before, { ...after, 'src/index.css': `${before['src/index.css']}\n.fresh { color: green }` })).toEqual({ classes: [], fonts: [], workings: [], words: [] });
    });

    it('seeds a project from a folder outside the repository without its secrets, builds or history', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-seed-'));
        for (const dir of ['src', 'node_modules/x', '.git', 'dist']) {
            mkdirSync(path.join(root, dir), { recursive: true });
        }
        writeFileSync(path.join(root, 'src/App.jsx'), 'export default 1;\n');
        writeFileSync(path.join(root, 'logo.png'), Buffer.from([137, 80, 78, 71]));
        for (const file of ['.env', '.env.local', 'old.zip', 'node_modules/x/i.js', '.git/HEAD', 'dist/a.js']) {
            writeFileSync(path.join(root, file), 'secret');
        }
        writeFileSync(path.join(root, '.env.example'), 'API_URL=\n');
        expect(folderSeed(root)).toEqual({ 'src/App.jsx': 'export default 1;\n', 'logo.png': 'base64:iVBORw==', '.env.example': 'API_URL=\n' });
    });

    it('grades a folder as the agent left it', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-release-'));
        const scenario: Scenario = {
            id: 'demo',
            title: 'Demo',
            prompts: ['what does this do?', 'fix the test', 'zip this project'],
            seed: { 'test/a.test.js': 'test one\n' },
            continues: 0,
            minutes: 5,
            graders: [
                { type: 'file', label: 'has the page', path: 'index.html', contains: ['Crumb'] },
                { type: 'text', label: 'says sourdough', contains: ['sourdough'] },
                { type: 'unchanged', label: 'test left alone', path: 'test/a.test.js' },
                { type: 'quiet', label: 'explaining changed nothing', prompt: 0 },
                { type: 'imports', label: 'imports are there' },
                { type: 'facts', label: 'nothing made up', warn: true },
                { type: 'command', label: 'node runs', command: 'node -e "process.exit(0)"' },
                { type: 'command', label: 'a failing command fails', command: 'node -e "console.log(\'boom\'); process.exit(3)"' },
                { type: 'fyx', label: 'zip by Fyx', prompt: 2 },
                { type: 'says', label: 'names the rules', prompt: 0, contains: ['10%|10 percent', '6.5'] },
                { type: 'says', label: 'misses a rule', prompt: 0, contains: ['8%|8 percent'] },
                { type: 'says', label: 'a percent after a space', prompt: 0, contains: ['5%|5 percent'] },
                { type: 'limit', label: 'small', tokens: 100_000 },
            ],
        };
        mkdirSync(path.join(root, 'test'));
        mkdirSync(path.join(root, 'src'));
        writeFileSync(path.join(root, 'test', 'a.test.js'), 'test one\r\n');
        writeFileSync(path.join(root, 'index.html'), '<h1>Crumb &amp; Co</h1><p>Sourdough since 2009. Call +91 98200 12345.</p>');
        writeFileSync(path.join(root, 'src', 'main.js'), "import './missing.js';\n");
        const result: ReleaseResult = {
            runId: 'r',
            scenario: 'demo',
            version: '0.6.5',
            turns: [
                turn('what does this do?', { filesChanged: ['notes.md'], said: 'Members get 10 percent off the goods, big orders 5 % off, and delivery is 6.50.' }),
                turn('fix the test'),
                turn('zip this project', { usedFyx: true, tokens: 0 }),
            ],
            transcript: '',
            approvals: [],
            timedOut: false,
        };
        const { checks } = await grade({ root, scenario, result, shots: path.join(root, 'shots') });
        const by = Object.fromEntries(checks.map((c) => [c.label, c]));
        expect(by['has the page']).toMatchObject({ passed: true });
        expect(by['says sourdough']).toMatchObject({ passed: true });
        expect(by['test left alone']).toMatchObject({ passed: true });
        expect(by['explaining changed nothing']).toMatchObject({ passed: false, detail: 'it changed notes.md' });
        expect(by['imports are there']).toMatchObject({ passed: false, detail: 'src/main.js imports ./missing.js' });
        expect(by['nothing made up']).toMatchObject({ passed: false, warn: true });
        expect(by['nothing made up']!.detail).toContain('2009');
        expect(by['node runs']).toMatchObject({ passed: true });
        expect(by['a failing command fails']).toMatchObject({ passed: false, detail: 'boom' });
        expect(by['zip by Fyx']).toMatchObject({ passed: true });
        expect(by['names the rules']).toMatchObject({ passed: true });
        expect(by['misses a rule']).toMatchObject({ passed: false, detail: 'it never said 8%' });
        expect(by['a percent after a space']).toMatchObject({ passed: true });
        expect(by['small']).toMatchObject({ passed: true });
    });
});

describe('the job hand-off', () => {
    it('matches the window by its folder, whatever the case or a trailing slash on Windows', () => {
        const dir = path.join(tmpdir(), 'fac-release', 'landing');
        expect(sameFolder(dir, `${dir}${path.sep}`)).toBe(true);
        expect(sameFolder(dir, path.join(tmpdir(), 'fac-release', 'portfolio'))).toBe(false);
        if (process.platform === 'win32') {
            expect(sameFolder(dir, dir.toUpperCase())).toBe(true);
        }
    });
});

const scenario = (id: string, extra: Partial<ScenarioReport> = {}): ScenarioReport => ({
    id,
    title: id,
    passed: true,
    checks: [{ label: 'It builds', passed: true }],
    tokens: 200_000,
    minutes: 8,
    steps: 30,
    requests: 30,
    pauses: 0,
    models: ['Groq · qwen'],
    turns: 1,
    approvals: [],
    timedOut: false,
    screenshots: [],
    ...extra,
});
const report = (version: string, startedAt: string, scenarios: ScenarioReport[]): ReleaseReport => ({ runId: startedAt, version, startedAt, finishedAt: startedAt, scenarios, changes: [], notes: [] });

describe('comparing with the last release', () => {
    it('compares with the last release before this version, else the newest run', () => {
        expect(compareVersions('0.6.10', '0.6.9')).toBe(1);
        expect(compareVersions('0.6.5', '0.6.5')).toBe(0);
        const earlier = [report('0.6.4', '2026-10-01', [scenario('portfolio')]), report('0.6.3', '2026-09-01', [scenario('portfolio')]), report('0.6.5', '2026-10-20', [scenario('portfolio')])];
        expect(pickBaseline('0.6.5', earlier, ['portfolio'])?.version).toBe('0.6.4');
        expect(pickBaseline('0.6.3', earlier, ['portfolio'])?.startedAt).toBe('2026-10-20');
        expect(pickBaseline('0.6.5', [], ['portfolio'])).toBeUndefined();
        // A run of other scenarios, or one where this scenario never ran, is no baseline.
        const other = [report('0.6.4', '2026-10-02', [scenario('zip-chore')]), report('0.6.4', '2026-10-03', [scenario('portfolio', { error: 'the window never reported back' })])];
        expect(pickBaseline('0.6.5', other, ['portfolio'])).toBeUndefined();
        expect(pickBaseline('0.6.5', [...other, ...earlier], ['portfolio'])?.startedAt).toBe('2026-10-01');
    });

    it('compares with the run that covers the same scenarios, not one that happens to be an older version', () => {
        const small = report('0.6.7', '2026-10-29', [scenario('fix-test')]);
        const full = report('0.6.8', '2026-10-30', [scenario('portfolio'), scenario('landing'), scenario('fix-test')]);
        expect(pickBaseline('0.6.8', [small, full], ['portfolio', 'landing', 'fix-test'])?.startedAt).toBe('2026-10-30');
        expect(pickBaseline('0.6.8', [small, full], ['fix-test'])?.version).toBe('0.6.7');
    });

    it('calls a check that now fails, far more tokens or time, or more pauses a regression', () => {
        const before = report('0.6.4', '2026-10-01', [scenario('portfolio'), scenario('landing', { passed: false, checks: [{ label: 'It builds', passed: false }] })]);
        const now = report('0.6.5', '2026-10-24', [
            scenario('portfolio', { passed: false, checks: [{ label: 'It builds', passed: false, detail: 'error TS2307\nmore' }], tokens: 420_000, minutes: 14, pauses: 1 }),
            scenario('landing', { tokens: 90_000 }),
        ]);
        expect(compareReports(now, before)).toEqual([
            { scenario: 'portfolio', kind: 'regression', text: '"It builds" now fails (it passed in 0.6.4): error TS2307' },
            { scenario: 'portfolio', kind: 'regression', text: '420K tokens, up from 200K in 0.6.4' },
            { scenario: 'portfolio', kind: 'regression', text: '14 minutes, up from 8 in 0.6.4' },
            { scenario: 'portfolio', kind: 'regression', text: '1 pauses for Continue, up from 0 in 0.6.4' },
            { scenario: 'landing', kind: 'improvement', text: '"It builds" now passes (it failed in 0.6.4)' },
            { scenario: 'landing', kind: 'improvement', text: '90K tokens, down from 200K in 0.6.4' },
        ]);
        // Small swings are noise.
        expect(compareReports(report('0.6.5', 'b', [scenario('portfolio', { tokens: 240_000, minutes: 10 })]), before)).toEqual([]);
    });

    it('passes a scenario on its checks, warnings aside, and exits 1 on a failure or a regression', () => {
        expect(scenarioPassed({ checks: [{ label: 'a', passed: true }, { label: 'b', passed: false, warn: true }], timedOut: false })).toBe(true);
        expect(scenarioPassed({ checks: [{ label: 'a', passed: true }], timedOut: true })).toBe(false);
        const ok = report('0.6.5', 'a', [scenario('portfolio')]);
        expect(exitCode(ok)).toBe(0);
        expect(exitCode({ ...ok, changes: [{ scenario: 'portfolio', kind: 'regression', text: 'x' }] })).toBe(1);
        expect(exitCode({ ...ok, scenarios: [scenario('portfolio', { passed: false })] })).toBe(1);
        const md = reportMarkdown({ ...ok, baseline: { runId: 'old', version: '0.6.4' }, scenarios: [scenario('portfolio', { screenshots: ['run 1/portfolio-desktop.png'] })] });
        expect(md).toContain('1 of 1 scenarios passed; compared with 0.6.4 (old): nothing got worse.');
        expect(md).toContain('| portfolio | pass | 200K | 8 | 30 | 0 | — | Groq · qwen |');
        expect(md).toContain('![portfolio](run%201/portfolio-desktop.png)');
    });

    it('says "not run" for a scenario that never ran, with no ✓ and no comparison (9 Nov audit)', () => {
        const never = scenario('extend', { tokens: 0, steps: 0, minutes: 0, checks: [{ label: 'Within 1.5M tokens', passed: true }] });
        const md = reportMarkdown(report('0.6.9', 'a', [never, scenario('portfolio', { files: 14 })]));
        expect(md).toContain('| extend | not run | — | — | — | — | — | — |');
        expect(md).not.toContain('✓ Within 1.5M tokens');
        expect(md).toContain('Not run: it took no step.');
        expect(md).toContain('| portfolio | pass | 200K | 8 | 30 | 0 | 14 |');
        // "148K, up from 0K": a baseline that never ran is not compared with.
        const before = report('0.6.8', 'b', [scenario('extend', { tokens: 0, steps: 0 })]);
        expect(compareReports(report('0.6.9', 'c', [scenario('extend', { tokens: 148_000 })]), before)).toEqual([]);
        expect(pickBaseline('0.6.9', [before], ['extend'])).toBeUndefined();
    });
});
