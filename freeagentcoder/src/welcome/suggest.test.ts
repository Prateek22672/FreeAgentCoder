import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { projectFacts, projectLine } from './facts';
import { welcomeHeading, welcomeSuggestions, type Habit, type ProjectFacts } from './suggest';

const NOW = Date.UTC(2026, 9, 24, 10);
const HOUR = 60 * 60 * 1000;
const EMPTY: ProjectFacts = { empty: true, name: 'new3', scripts: [], tests: false, git: false };
const SITE: ProjectFacts = { empty: false, name: 'new2', scripts: ['dev', 'build', 'lint'], stack: 'fullstack', tests: false, git: true };
const habit = (kind: string, prompt: string, hoursAgo: number, extra: Partial<Habit> = {}): Habit => ({ kind, prompt, at: NOW - hoursAgo * HOUR, outcome: 'completed', workspace: '/w/new2', ...extra });
const ids = (list: { id: string }[]) => list.map((s) => s.id);

describe('the welcome screen', () => {
    it('shows a new person in an empty folder what it does best, and nothing that needs a project', () => {
        const items = welcomeSuggestions({ project: EMPTY, habits: [], now: NOW, fyx: true, canTest: false });
        expect(ids(items)).toEqual(['portfolio', 'fullstack', 'landing', 'deck', 'screenshot', 'game']);
        expect(items[0]).toMatchObject({ label: 'Create a portfolio website for me', note: 'designed start' });
        expect(welcomeHeading(EMPTY, [])).toBe('What would you like to make?');
    });

    it('gives a project what fits it: run it, check it, fix it, its own stack’s next step', () => {
        const items = welcomeSuggestions({ project: SITE, habits: [], now: NOW, fyx: true, canTest: true, workspace: '/w/new2' });
        expect(ids(items)).toEqual(['run', 'test', 'fix', 'explain', 'design', 'api-tests']);
        expect(items[0]).toMatchObject({ label: 'Run new2 locally', note: 'Instant · no AI tokens' });
        expect(welcomeHeading(SITE, [], '/w/new2')).toBe('Suggested for new2');
        // No dev script, no Fyx, no checks: none of those.
        expect(ids(welcomeSuggestions({ project: { ...SITE, scripts: [] }, habits: [], now: NOW, fyx: false, canTest: false }))).not.toEqual(expect.arrayContaining(['run', 'test']));
    });

    it('puts the task that paused here first, and reopens its chat', () => {
        const habits = [habit('build', 'create the whole fullstack project and run it locally', 5, { outcome: 'budget', chatId: 'chat-1' })];
        const items = welcomeSuggestions({ project: SITE, habits, now: NOW, fyx: true, canTest: true, workspace: '/w/new2' });
        expect(items[0]).toMatchObject({ id: 'resume', action: 'openChat', chatId: 'chat-1', note: 'paused' });
        expect(items[0]!.label).toBe('Pick up: create the whole fullstack project and run it local…');
        // Done, or too long ago, or in another project: no.
        expect(welcomeSuggestions({ project: SITE, habits: [{ ...habits[0]!, outcome: 'completed' }], now: NOW, fyx: true, canTest: true, workspace: '/w/new2' })[0]!.id).not.toBe('resume');
        expect(welcomeSuggestions({ project: SITE, habits: [{ ...habits[0]!, at: NOW - 100 * HOUR }], now: NOW, fyx: true, canTest: true, workspace: '/w/new2' })[0]!.id).not.toBe('resume');
        expect(welcomeSuggestions({ project: SITE, habits, now: NOW, fyx: true, canTest: true, workspace: '/w/other' })[0]!.id).not.toBe('resume');
    });

    it('moves up what an active person does most, and offers their own frequent request', () => {
        const habits = [
            ...['zip this project', 'zip this project', 'make a zip'].map((p, i) => habit('fyx:zip', p, 10 + i)),
            ...['fix the login error', 'fix the build'].map((p, i) => habit('fix', p, 20 + i)),
            ...[1, 2, 3].map((i) => habit('design', 'make the dashboard cards prettier', 30 + i)),
        ];
        const items = welcomeSuggestions({ project: SITE, habits, now: NOW, fyx: true, canTest: true, workspace: '/w/new2' });
        expect(ids(items)).toContain('zip');
        expect(ids(items).indexOf('design')).toBeLessThan(ids(items).indexOf('explain') === -1 ? 99 : ids(items).indexOf('explain'));
        expect(items.find((s) => s.id.startsWith('again-'))).toMatchObject({ label: 'Make the dashboard cards prettier', prompt: 'make the dashboard cards prettier', note: 'you ask this often' });
        expect(welcomeHeading(SITE, habits, '/w/new2')).toBe('Suggested for new2');
    });

    it('never offers a frequent request that only makes sense inside its chat ("Open it")', () => {
        const habits = ['open it', 'run it again', 'fix that', 'please check this'].flatMap((p) => [1, 2, 3].map((i) => habit('chore', p, i)));
        const offered = welcomeSuggestions({ project: SITE, habits, now: NOW, fyx: true, canTest: true, workspace: '/w/new2' }).filter((s) => s.id.startsWith('again-'));
        expect(offered).toEqual([]);
        // A concrete one is still offered.
        const concrete = [1, 2, 3].map((i) => habit('chore', 'open the app in the browser', i));
        expect(welcomeSuggestions({ project: SITE, habits: concrete, now: NOW, fyx: true, canTest: true, workspace: '/w/new2' }).some((s) => s.id.startsWith('again-'))).toBe(true);
    });

    it('leads an empty folder with the kind of thing the person builds', () => {
        const habits = [habit('documents', 'make a 10 slide ppt on climate change', 3), habit('documents', 'create a pdf report on sales', 4)];
        expect(welcomeSuggestions({ project: EMPTY, habits, now: NOW, fyx: true, canTest: false })[0]!.id).toBe('deck');
        expect(welcomeHeading(EMPTY, habits)).toBe('Start something new');
        // The chat and extension kits wait below the six until the person builds those.
        const extensions = [habit('build', 'build a chrome extension that hides spoilers', 3), habit('build', 'make an edge add-on for my notes', 4)];
        expect(welcomeSuggestions({ project: EMPTY, habits: extensions, now: NOW, fyx: true, canTest: false })[0]).toMatchObject({ id: 'extension', note: 'loads first time' });
        const chats = [habit('build', 'build an ai chat app for my bakery', 3)];
        expect(welcomeSuggestions({ project: EMPTY, habits: chats, now: NOW, fyx: true, canTest: false })[0]!.id).toBe('chat');
    });
});

describe('what the welcome screen reads about a folder', () => {
    it('knows an empty folder, a full-stack app, its scripts and tests', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-welcome-'));
        const empty = path.join(root, 'empty');
        mkdirSync(path.join(empty, '.freeagentcoder'), { recursive: true });
        writeFileSync(path.join(empty, 'README.md'), '# notes');
        expect(await projectFacts(empty)).toMatchObject({ empty: true, name: 'empty', stack: undefined });

        const app = path.join(root, 'new2');
        mkdirSync(path.join(app, 'client'), { recursive: true });
        mkdirSync(path.join(app, 'server'), { recursive: true });
        mkdirSync(path.join(app, '.git'));
        writeFileSync(path.join(app, 'package.json'), JSON.stringify({ scripts: { dev: 'concurrently …', build: 'x', test: 'echo "Error: no test specified" && exit 1' } }));
        writeFileSync(path.join(app, 'client', 'package.json'), JSON.stringify({ dependencies: { react: '19' } }));
        writeFileSync(path.join(app, 'server', 'package.json'), JSON.stringify({ dependencies: { express: '5' }, scripts: { test: 'vitest run' } }));
        expect(await projectFacts(app)).toEqual({ empty: false, name: 'new2', scripts: ['dev', 'build', 'test'], stack: 'fullstack', tests: true, git: true });
    });
});

describe('the project line on the home screen', () => {
    it('names the project, its branch and what it is built with', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-line-'));
        const app = path.join(root, 'new2');
        for (const dir of ['client', 'server', '.git']) {
            mkdirSync(path.join(app, dir), { recursive: true });
        }
        writeFileSync(path.join(app, '.git', 'HEAD'), 'ref: refs/heads/main\n');
        writeFileSync(path.join(app, 'client', 'package.json'), JSON.stringify({ dependencies: { react: '19' }, devDependencies: { typescript: '5', tailwindcss: '4', vite: '6' } }));
        writeFileSync(path.join(app, 'server', 'package.json'), JSON.stringify({ dependencies: { express: '5', mongoose: '8' } }));
        expect(await projectLine(app)).toEqual({ name: 'new2', branch: 'main', tech: ['React', 'TypeScript', 'Tailwind', 'Express', 'MongoDB'] });

        const py = path.join(root, 'api');
        mkdirSync(path.join(py, '.git'), { recursive: true });
        writeFileSync(path.join(py, '.git', 'HEAD'), 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0\n');
        writeFileSync(path.join(py, 'pyproject.toml'), '[project]\ndependencies = [\n  "fastapi>=0.115",\n]\n');
        expect(await projectLine(py)).toEqual({ name: 'api', branch: 'a1b2c3d', tech: ['FastAPI', 'Python'] });
    });
});
