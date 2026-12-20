import { describe, expect, it } from 'vitest';
import type { CommandRun } from './playbooks';
import { namedFiles, sectionLines, summaryFeedback, summaryMismatches } from './summaryFacts';

const run = (command: string, exitCode = 0): CommandRun => ({ command, exitCode, background: false });
const onDisk = (files: string[]) => async (file: string) => files.includes(file.replace(/\\/g, '/'));

const SUMMARY = `Done! The tracker now saves expenses.

### Changes
- \`server/models/Expense.js\` — the expense record
- \`server/routes/expenses.js\` — list, add and delete
- \`client/src/seed.js\` — sample expenses

### Verification
- ✓ \`npm run build\` — built
- ✓ \`npm test\` — 12 passed
- ✗ \`npm run lint\` — not set up

Want me to add a monthly total?`;

describe('a summary checked against what the task did (9 Nov audit)', () => {
    it('reads the Changes and Verification sections', () => {
        expect(sectionLines(SUMMARY, 'Changes')).toHaveLength(3);
        expect(sectionLines(SUMMARY, 'Verification')).toHaveLength(3);
        expect(sectionLines('Done.', 'Changes')).toEqual([]);
    });

    it('names a file that is not there, and a ✓ check that never ran', async () => {
        const wrong = await summaryMismatches(SUMMARY, [run('cd client && npm run build')], onDisk(['server/models/Expense.js', 'server/routes/expenses.js']));
        expect(wrong).toEqual([
            'It lists `client/src/seed.js` under Changes, but there is no such file in the project.',
            'It marks `npm test` ✓, but that did not run in this task.',
        ]);
    });

    it('takes a tool that ran as run, and still names one that did not', async () => {
        const reply = '### Verification\n- ✓ `check_page` — every screen loads\n- ✓ `test_app` — 24 pressed';
        expect(await summaryMismatches(reply, [], onDisk([]), new Set(['check_page', 'test_app']))).toEqual([]);
        expect(await summaryMismatches(reply, [], onDisk([]), new Set(['check_page']))).toEqual(['It marks `test_app` ✓, but that did not run in this task.']);
    });

    it('names a ✓ for the page when the last look at it found errors, in code or in plain words', async () => {
        const reply = '### Verification\n- ✓ `check_page` — the home page loads\n- ✓ Nothing broke: every page renders with no console errors\n- ✓ `npm run build` passes';
        const runs = [run('npm run build')];
        expect(await summaryMismatches(reply, runs, onDisk([]), new Set(['check_page']))).toEqual([]);
        expect(await summaryMismatches(reply, runs, onDisk([]), new Set(['check_page']), true)).toEqual([
            'It marks "`check_page` — the home page loads" ✓, but the last check of the page in this task found errors.',
            'It marks "Nothing broke: every page renders with no console errors" ✓, but the last check of the page in this task found errors.',
        ]);
    });

    it('names a ✓ check whose last run failed', async () => {
        const wrong = await summaryMismatches(SUMMARY, [run('npm run build'), run('npm test', 1)], onDisk(['server/models/Expense.js', 'server/routes/expenses.js', 'client/src/seed.js']));
        expect(wrong).toEqual(['It marks `npm test` ✓, but its last run failed (exit 1).']);
    });

    it('leaves an honest summary alone, including checks diagnose ran and a ✗ it admits', async () => {
        const runs = [run('npx tsc --noEmit'), run('npm run build'), run('npm test')];
        const files = ['server/models/Expense.js', 'server/routes/expenses.js', 'client/src/seed.js'];
        expect(await summaryMismatches(SUMMARY, runs, onDisk(files))).toEqual([]);
        expect(await summaryMismatches('### Verification\n- ✓ `tsc --noEmit` — no errors', runs, onDisk([]))).toEqual([]);
        // A removed file is not looked for.
        expect(await summaryMismatches('### Changes\n- `old.js` — removed', [], onDisk([]))).toEqual([]);
    });

    it('reads a short form as the files it names (16 Dec: four icons sent an honest summary back)', async () => {
        expect(namedFiles('assets/icon-16/32/48/128.png')).toEqual(['assets/icon-16.png', 'assets/icon-32.png', 'assets/icon-48.png', 'assets/icon-128.png']);
        expect(namedFiles('options/{options.html,options.js}')).toEqual(['options/options.html', 'options/options.js']);
        expect(namedFiles('src/App.jsx')).toEqual(['src/App.jsx']);
        const icons = ['assets/icon-16.png', 'assets/icon-32.png', 'assets/icon-48.png', 'assets/icon-128.png'];
        const reply = '### Changes\n- `assets/icon-16/32/48/128.png` — generated icons\n- `src/*.js` — helpers';
        expect(await summaryMismatches(reply, [], onDisk(icons))).toEqual([]);
        // One of them missing is still named.
        expect(await summaryMismatches(reply, [], onDisk(icons.slice(1)))).toEqual(['It lists `assets/icon-16/32/48/128.png` under Changes, but there is no such file in the project.']);
        expect(summaryFeedback(['x'])).toMatch(/do not re-read files/);
    });
});
