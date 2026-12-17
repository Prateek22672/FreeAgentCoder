import { describe, expect, it } from 'vitest';
import { CONTINUE_PROMPT, WRAP_UP_PROMPT } from '../lab/release/job';
import { nextActions, type ProjectNow, type TaskEnd } from './nextActions';
import { TEST_PROMPT } from './testing';

const ids = (list: { id: string }[]) => list.map((a) => a.id);
const built: TaskEnd = { reason: 'completed', files: [{ path: 'src/App.tsx' }, { path: 'src/styles.css' }] };
const everything: ProjectNow = { git: true, changes: true, hostable: true, checks: true };
const url = { kind: 'url' as const, target: 'http://localhost:5173/', auto: true };

describe('what to do next, under a task that ended', () => {
    it('offers nothing after an instant answer or a task the person stopped', () => {
        expect(nextActions({ ...built, quiet: true }, everything)).toEqual([]);
        expect(nextActions({ ...built, reason: 'aborted' }, everything)).toEqual([]);
    });

    it('a paused task carries on or wraps up, and says how far it got', () => {
        const paused = nextActions({ reason: 'budget', files: built.files, standing: { done: 3, total: 5, left: ['Tests'] } }, everything);
        expect(paused).toEqual([
            expect.objectContaining({ id: 'continue', action: 'continue', prompt: CONTINUE_PROMPT, because: '3 of 5 steps of the plan done' }),
            expect.objectContaining({ id: 'wrap-up', action: 'wrapUp', prompt: WRAP_UP_PROMPT }),
        ]);
        // Nothing that celebrates: no commit, no publish, even with changes and a site.
        expect(ids(paused)).not.toEqual(expect.arrayContaining(['commit', 'deploy']));
        expect(nextActions({ reason: 'max_steps', files: [] })[0]!.because).toBe('It paused at the step limit');
        expect(nextActions({ reason: 'budget', cause: 'looping', files: [] })[0]!.because).toBe('It paused: it was going round in circles');
    });

    it('a failed task tries again, with why it stopped in plain words, and what is still broken', () => {
        const failed = nextActions({ reason: 'error', cause: 'provider:quota', files: built.files }, everything);
        expect(failed).toEqual([expect.objectContaining({ id: 'retry', label: 'Try again', action: 'continue', because: 'The AI provider stopped answering' })]);
        expect(nextActions({ reason: 'error', cause: 'context-full', files: [] })[0]!.because).toBe('The conversation grew too long for the model');
        const broken = nextActions({ reason: 'error', files: [], standing: { done: 1, total: 2, left: [], problem: 'npm run build: Cannot find module ./Card' } });
        expect(ids(broken)).toEqual(['retry', 'fix']);
        expect(broken[1]!.prompt).toContain('Cannot find module ./Card');
    });

    it('a task that built nothing is not finished: Continue, nothing else', () => {
        expect(nextActions({ ...built, files: [], idle: true }, everything)).toEqual([expect.objectContaining({ id: 'continue', because: 'It ended before building anything' })]);
    });

    it('a check that failed after the last change comes first, and no commit or publish after a failure', () => {
        const proof = [
            { label: 'Types', ok: true },
            { label: 'Build', ok: false, detail: 'exit 1' },
        ];
        const next = nextActions({ ...built, proof, preview: url }, everything);
        expect(ids(next)).toEqual(['fix', 'preview']);
        expect(next[0]).toMatchObject({ label: 'Fix what failed', because: 'Build failed in the last check', prompt: 'Fix what failed: Build (exit 1). Then run it again.' });
        // One that failed before the last change says nothing about the code as it is: not a failure now.
        expect(ids(nextActions({ ...built, proof: [{ label: 'Build', ok: false, stale: true }] }, everything))[0]).not.toBe('fix');
    });

    it('after a build that passed: look at it, commit it, put it online, each only when true now', () => {
        const next = nextActions({ ...built, preview: url, proof: [{ label: 'Build', ok: true }] }, everything);
        // The build passed after the last change, so the checks are not offered again.
        expect(ids(next)).toEqual(['preview', 'commit', 'deploy']);
        expect(next[0]).toMatchObject({ label: 'Open the preview', because: 'Running at localhost:5173', action: 'preview', preview: url });
        expect(next[1]).toMatchObject({ because: '2 changed files not committed yet', prompt: 'Commit my changes with a clear message' });
        expect(next[2]).toMatchObject({ label: 'Put it online', category: 'ship' });
    });

    it('offers the checks when code changed and none of them passed after it', () => {
        const next = nextActions(built, { checks: true });
        expect(next).toEqual([expect.objectContaining({ id: 'test', action: 'test', prompt: TEST_PROMPT, because: '2 files changed and no check ran after' })]);
        expect(nextActions({ ...built, proof: [{ label: 'Tests', ok: true, stale: true }] }, { checks: true })[0]!.because).toBe('The checks ran before the last change');
        // Not for a project with no checks, a change to the docs only, or the test run itself.
        expect(nextActions(built, { checks: false })).toEqual([]);
        expect(nextActions({ ...built, files: [{ path: 'README.md' }] }, { checks: true })).toEqual([]);
        expect(nextActions({ ...built, test: true }, { checks: true })).toEqual([]);
        // A page that loaded is no project check: the checks are still offered.
        expect(ids(nextActions({ ...built, proof: [{ label: 'Page loads', ok: true }] }, { checks: true }))).toEqual(['test']);
    });

    it('never offers a commit with nothing to commit, or a publish that is not one step or already done', () => {
        expect(ids(nextActions(built, { ...everything, changes: false }))).not.toContain('commit');
        // git could not tell: not offered.
        expect(ids(nextActions(built, { ...everything, changes: undefined }))).not.toContain('commit');
        expect(ids(nextActions(built, { ...everything, git: false }))).not.toContain('commit');
        expect(ids(nextActions({ ...built, commands: ['git add -A && git commit -m "Add cards"'] }, everything))).not.toContain('commit');
        expect(ids(nextActions(built, { ...everything, hostable: false }))).not.toContain('deploy');
        expect(ids(nextActions({ ...built, commands: ['npx vercel deploy --prod --yes'] }, everything))).not.toContain('deploy');
        // Nothing known about the project: only what the task itself shows.
        expect(nextActions({ ...built, preview: url })).toEqual([expect.objectContaining({ id: 'preview' })]);
    });

    it('an answer that changed nothing has nothing next, and there are never more than three', () => {
        expect(nextActions({ reason: 'completed', files: [] }, everything)).toEqual([]);
        const all = nextActions({ ...built, preview: { kind: 'file', target: 'site/index.html', auto: true } }, everything);
        expect(ids(all)).toEqual(['preview', 'test', 'commit']);
        expect(all[0]).toMatchObject({ label: 'Open the page', because: 'index.html is ready to open' });
    });
});
