import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { factsNow, projectFacts, projectLine } from './facts';
import { checkable, welcomeHeading, welcomeSuggestions, type Habit, type ProjectFacts } from './suggest';

const NOW = Date.UTC(2026, 9, 24, 10);
const HOUR = 60 * 60 * 1000;
const EMPTY: ProjectFacts = { empty: true, name: 'new3', scripts: [], tests: false, git: false };
const SITE: ProjectFacts = { empty: false, name: 'new2', scripts: ['dev', 'build', 'lint'], stack: 'fullstack', tests: false, git: true };
const habit = (kind: string, prompt: string, hoursAgo: number, extra: Partial<Habit> = {}): Habit => ({ kind, prompt, at: NOW - hoursAgo * HOUR, outcome: 'completed', workspace: '/w/new2', ...extra });
const ids = (list: { id: string }[]) => list.map((s) => s.id);

describe('the welcome screen', () => {
    it('shows a new person in an empty folder what it does best, and nothing that needs a project', () => {
        const items = welcomeSuggestions({ project: EMPTY, habits: [], now: NOW, fyx: true, canTest: false });
        // The six best first; the chat and extension kits wait in "More ideas" (the list now holds up to ten).
        expect(ids(items)).toEqual(['portfolio', 'fullstack', 'landing', 'deck', 'screenshot', 'game', 'chat', 'extension']);
        expect(items[0]).toMatchObject({ label: 'Create a portfolio website for me', note: 'designed start', category: 'build' });
        // No reason is made up for a starter when nothing about this person supports one.
        expect(items.every((item) => item.category === 'build' && item.because === undefined)).toBe(true);
        expect(welcomeHeading(EMPTY, [])).toBe('What would you like to make?');
    });

    it('gives a project what fits it: run it, check it, fix it, its own stack’s next step', () => {
        const items = welcomeSuggestions({ project: SITE, habits: [], now: NOW, fyx: true, canTest: true, workspace: '/w/new2' });
        expect(ids(items).slice(0, 6)).toEqual(['run', 'test', 'fix', 'explain', 'design', 'api-tests']);
        // The rest wait under "More ideas"; no commit (git could not tell), no publish (not one step).
        expect(ids(items)).toEqual(['run', 'test', 'fix', 'explain', 'design', 'api-tests', 'check', 'zip']);
        expect(items[0]).toMatchObject({ label: 'Run new2 locally', note: 'Instant · no AI tokens' });
        expect(welcomeHeading(SITE, [], '/w/new2')).toBe('Suggested for new2');
        // No dev script, no Fyx, no checks: none of those.
        expect(ids(welcomeSuggestions({ project: { ...SITE, scripts: [] }, habits: [], now: NOW, fyx: false, canTest: false }))).not.toEqual(expect.arrayContaining(['run', 'test']));
    });

    it('says why each is offered, from a fact about this project, and groups it by what it does', () => {
        const items = welcomeSuggestions({ project: SITE, habits: [], now: NOW, fyx: true, canTest: true, workspace: '/w/new2' });
        const by = (id: string) => items.find((item) => item.id === id)!;
        expect(by('run')).toMatchObject({ category: 'check', because: 'Has a "dev" script' });
        expect(by('test')).toMatchObject({ category: 'check', because: 'Has a "build" script' });
        expect(by('design')).toMatchObject({ category: 'build', because: 'A full-stack app with pages' });
        expect(by('api-tests')).toMatchObject({ category: 'check', because: 'No tests yet' });
        expect(by('fix')).toMatchObject({ category: 'fix' });
        expect(by('fix').because).toBeUndefined();
        expect(by('explain')).toMatchObject({ category: 'learn' });
        expect(by('zip')).toMatchObject({ category: 'ship' });
        expect(welcomeSuggestions({ project: { ...SITE, tests: true }, habits: [], now: NOW, fyx: true, canTest: true })[1]).toMatchObject({ id: 'test', because: 'Tests found in the project' });
        // With something to commit and a site one step can publish: both, each with its reason.
        const ready = welcomeSuggestions({ project: { ...SITE, changes: true, hostable: true }, habits: [], now: NOW, fyx: true, canTest: true });
        expect(ready.find((item) => item.id === 'commit')).toMatchObject({ category: 'ship', because: 'Uncommitted changes in git' });
        expect(ready.find((item) => item.id === 'deploy')).toMatchObject({ category: 'ship', because: 'A site that goes online in one step' });
    });

    it('offers the checks wherever there is something to check, whoever pays for the model', () => {
        // The editor adds whether a model can run them (a key of the person's own, or the free trial).
        expect(checkable(SITE)).toBe(true);
        expect(checkable({ ...SITE, scripts: ['dev'] })).toBe(false);
        expect(checkable({ ...SITE, scripts: [], tests: true })).toBe(true);
        expect(checkable({ ...SITE, scripts: [], stack: 'python' })).toBe(true);
        expect(checkable(EMPTY)).toBe(false);
        expect(checkable(undefined)).toBe(false);
    });

    it('puts the task that paused here first, and reopens its chat', () => {
        const habits = [habit('build', 'create the whole fullstack project and run it locally', 5, { outcome: 'budget', chatId: 'chat-1' })];
        const items = welcomeSuggestions({ project: SITE, habits, now: NOW, fyx: true, canTest: true, workspace: '/w/new2' });
        expect(items[0]).toMatchObject({ id: 'resume', action: 'openChat', chatId: 'chat-1', note: 'paused', because: 'Paused 5 hours ago' });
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
        expect(items.find((s) => s.id.startsWith('again-'))).toMatchObject({ label: 'Make the dashboard cards prettier', prompt: 'make the dashboard cards prettier', note: 'you ask this often', category: 'build', because: 'Asked 3 times this month' });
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
        expect(welcomeSuggestions({ project: EMPTY, habits, now: NOW, fyx: true, canTest: false })[0]).toMatchObject({ id: 'deck', because: 'Like what you made lately' });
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
        // A fake .git folder: git cannot tell, so changes stays unknown. A server app is not one-step hostable.
        expect(await projectFacts(app)).toEqual({ empty: false, name: 'new2', scripts: ['dev', 'build', 'test'], stack: 'fullstack', tests: true, git: true, changes: undefined, hostable: false });
    });

    it('offers "Commit" only with something to commit, and "Put it online" only for what one step can publish', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-honest-'));
        const site = path.join(root, 'bakery');
        mkdirSync(site);
        writeFileSync(path.join(site, 'index.html'), '<h1>Bakery</h1>');
        const git = (...args: string[]) => execFileSync('git', args, { cwd: site, stdio: 'ignore' });
        git('init', '-q');
        git('-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.');
        git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'first');
        const clean = await projectFacts(site);
        expect(clean).toMatchObject({ git: true, changes: false, hostable: true });
        // The same facts for the next steps after a task: nothing to commit, one step to publish, nothing to check.
        expect(await factsNow(site)).toEqual({ git: true, changes: false, hostable: true, checks: false });
        const offered = (facts: ProjectFacts) => ids(welcomeSuggestions({ project: facts, habits: [habit('git', 'commit', 2), habit('deploy', 'deploy it', 3)], now: NOW, fyx: false, canTest: false }));
        expect(offered(clean)).not.toContain('commit');
        expect(offered(clean)).toContain('deploy');

        writeFileSync(path.join(site, 'menu.html'), '<p>Bread</p>');
        const changed = await projectFacts(site);
        expect(changed.changes).toBe(true);
        expect(offered(changed)).toContain('commit');
        expect((await factsNow(site)).changes).toBe(true);
        // When git cannot tell, no commit is offered: it may have nothing to commit.
        expect(offered({ ...changed, changes: undefined })).not.toContain('commit');

        const api = path.join(root, 'api');
        mkdirSync(api);
        writeFileSync(path.join(api, 'package.json'), JSON.stringify({ dependencies: { express: '5' } }));
        expect(await projectFacts(api)).toMatchObject({ hostable: false });
        expect(offered({ ...changed, hostable: false })).not.toContain('deploy');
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
