import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { GROUPS, STARTERS, starterUrl, taskById, TEST_TASKS } from '../lib/testTasks';

const site = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('the task catalogue', () => {
    it('has about 30 tasks, mostly the everyday ones, and only a few hard ones', () => {
        expect(TEST_TASKS.length).toBeGreaterThanOrEqual(28);
        expect(TEST_TASKS.length).toBeLessThanOrEqual(36);
        const inGroup = (group: string) => TEST_TASKS.filter((t) => t.group === group).length;
        expect(inGroup('every-day')).toBeGreaterThan(inGroup('regular'));
        expect(inGroup('regular')).toBeGreaterThan(inGroup('hard'));
        expect(inGroup('hard')).toBeGreaterThan(0);
        for (const group of GROUPS) expect(inGroup(group.id)).toBeGreaterThan(0);
    });

    it('gives every task a unique id that is safe in a path', () => {
        const ids = TEST_TASKS.map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
        expect(taskById(ids[0]!)).toBe(TEST_TASKS[0]);
        expect(taskById('not-a-task')).toBeUndefined();
    });

    it('gives every task a clear prompt, a different hurried prompt, a time and 3 to 6 checks', () => {
        for (const task of TEST_TASKS) {
            expect(task.title.length, task.id).toBeGreaterThan(3);
            expect(task.clearPrompt.length, task.id).toBeGreaterThan(15);
            expect(task.messyPrompt.length, task.id).toBeGreaterThan(2);
            expect(task.messyPrompt, task.id).not.toBe(task.clearPrompt);
            expect(task.minutes, task.id).toBeGreaterThan(0);
            expect(task.checks.length, task.id).toBeGreaterThanOrEqual(3);
            expect(task.checks.length, task.id).toBeLessThanOrEqual(6);
        }
    });

    it('marks clarity tasks, and each has an unclear prompt and an answer to give when asked', () => {
        const clarity = TEST_TASKS.filter((t) => t.tests === 'clarity');
        expect(clarity.length).toBeGreaterThanOrEqual(3);
        for (const task of clarity) {
            expect(task.unclearPrompt, task.id).toBeTruthy();
            expect(task.answerIfAsked, task.id).toBeTruthy();
        }
        // The folder with two projects, where the right thing is to ask which one.
        const twoProjects = taskById('clarity-two-projects')!;
        expect(twoProjects.starter).toBe('two-projects');
        expect(twoProjects.unclearPrompt).toBe('improve and run it');
    });

    it('never uses a real name in its examples', () => {
        // The only people in the catalogue are the two placeholders.
        const text = JSON.stringify(TEST_TASKS);
        for (const name of text.match(/\b[A-Z][a-z]+'s\b/g) ?? []) expect(['Maya\'s', 'Joaquin\'s'], name).toContain(name);
    });
});

describe('the starter projects', () => {
    it('has at least 6, and every task names a real one', () => {
        expect(STARTERS.length).toBeGreaterThanOrEqual(6);
        const known = new Set(STARTERS.map((s) => s.id));
        for (const task of TEST_TASKS) if (task.starter) expect(known.has(task.starter), task.id).toBe(true);
    });

    it('is used by the catalogue, every one of them', () => {
        for (const starter of STARTERS) expect(TEST_TASKS.some((t) => t.starter === starter.id), starter.id).toBe(true);
    });

    for (const starter of STARTERS) {
        describe(starter.id, () => {
            const zipFile = path.join(site, 'public', 'testing', `${starter.id}.zip`);
            const sourceDir = path.join(site, 'test-starters', starter.id);

            it('has its sources and its zip, at the address tasks link to', () => {
                expect(existsSync(sourceDir)).toBe(true);
                expect(existsSync(zipFile)).toBe(true);
                expect(starterUrl(starter.id)).toBe(`/testing/${starter.id}.zip`);
            });

            it('has one wrapper folder named after the project, and no modules or secrets', () => {
                const names = Object.keys(unzipSync(readFileSync(zipFile)));
                expect(names.length).toBeGreaterThan(1);
                for (const name of names) {
                    expect(name.startsWith(`${starter.id}/`), name).toBe(true);
                    expect(name, name).not.toMatch(/(^|\/)(node_modules|\.git|__pycache__)\//);
                    expect(name, name).not.toMatch(/(^|\/)\.env/);
                }
            });

            it('holds exactly the files in its sources, so the zip is up to date', () => {
                const walk = (dir: string, prefix: string): [string, string][] =>
                    readdirSync(dir).flatMap((name) => {
                        const full = path.join(dir, name);
                        return statSync(full).isDirectory() ? walk(full, `${prefix}/${name}`) : ([[`${prefix}/${name}`, full]] as [string, string][]);
                    });
                const zipped = unzipSync(readFileSync(zipFile));
                const sources = walk(sourceDir, starter.id);
                expect(Object.keys(zipped).sort()).toEqual(sources.map(([name]) => name).sort());
                // Line endings aside: git on Windows can check the sources out as CRLF.
                const text = (bytes: Uint8Array) => Buffer.from(bytes).toString('utf8').replace(/\r\n/g, '\n');
                for (const [name, full] of sources) expect(text(zipped[name]!) === text(readFileSync(full)), `${name} differs: run scripts/make-test-starters.mjs`).toBe(true);
            });
        });
    }
});
