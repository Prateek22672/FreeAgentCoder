import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ShadowCheckpoints } from '../src/node/checkpoints';

describe('checkpoints of the whole project', () => {
    it('restores an earlier state, including what a command added, and the restore can be undone', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'cp-project-'));
        const home = mkdtempSync(path.join(tmpdir(), 'cp-home-'));
        writeFileSync(path.join(root, 'app.ts'), 'export const a = 1;\n');
        writeFileSync(path.join(root, '.gitignore'), 'secret.env\n');
        writeFileSync(path.join(root, 'secret.env'), 'KEY=1\n');
        mkdirSync(path.join(root, 'node_modules', 'x'), { recursive: true });
        writeFileSync(path.join(root, 'node_modules', 'x', 'index.js'), 'module.exports = 1;\n');
        const cp = new ShadowCheckpoints(root, home);
        const before = await cp.snapshot('Before: build it');
        expect(before).toMatch(/^[0-9a-f]{40}$/);
        // The task edits a file and a command adds another.
        writeFileSync(path.join(root, 'app.ts'), 'export const a = 2;\n');
        mkdirSync(path.join(root, 'src'));
        writeFileSync(path.join(root, 'src', 'generated.ts'), 'export {};\n');
        await cp.snapshot('After: build it');
        expect(await cp.snapshot('nothing changed')).toBeUndefined();
        const list = await cp.list();
        expect(list.map((c) => c.label)).toEqual(['After: build it', 'Before: build it']);
        // What a restore would change, shown before it does (Compare).
        expect(await cp.changes(before!)).toEqual(['M app.ts', 'A src/generated.ts']);

        const result = await cp.restore(before!, 'Before: build it');
        expect(result).toEqual({ restored: true, removed: ['src/generated.ts'] });
        expect(readFileSync(path.join(root, 'app.ts'), 'utf8')).toBe('export const a = 1;\n');
        expect(existsSync(path.join(root, 'src', 'generated.ts'))).toBe(false);
        // Ignored and excluded files were never touched, nor recorded.
        expect(readFileSync(path.join(root, 'secret.env'), 'utf8')).toBe('KEY=1\n');
        expect(existsSync(path.join(root, 'node_modules', 'x', 'index.js'))).toBe(true);
        // The present was recorded before the restore (here it already was, as "After"), so the restore can be undone.
        const after = await cp.list();
        expect(after.map((c) => c.label).slice(0, 2)).toEqual(['Restored to Before: build it', 'After: build it']);
        await cp.restore(after[1]!.sha, 'undo');
        expect(readFileSync(path.join(root, 'app.ts'), 'utf8')).toBe('export const a = 2;\n');
        expect(existsSync(path.join(root, 'src', 'generated.ts'))).toBe(true);
        // Never the project's own repository.
        expect(existsSync(path.join(root, '.git'))).toBe(false);
    }, 60_000);

    // 4 Dec 2026: opened on C:\My Projects (30 projects), every task's first snapshot ran out of time and left what it had
    // written; 11.8 GB built up without one finished checkpoint.
    it('stays off in a folder of several projects, and removes a history that never finished', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'cp-projects-'));
        const home = mkdtempSync(path.join(tmpdir(), 'cp-home-'));
        for (const name of ['shop', 'blog', 'api']) mkdirSync(path.join(root, name, '.git'), { recursive: true });
        const cp = new ShadowCheckpoints(root, home);
        // What an older version left: objects, no commit.
        mkdirSync(path.join(cp.gitDir, 'refs', 'heads'), { recursive: true });
        mkdirSync(path.join(cp.gitDir, 'objects', 'ab'), { recursive: true });
        writeFileSync(path.join(cp.gitDir, 'objects', 'ab', 'cdef'), 'half a snapshot');

        expect(await cp.snapshot('Before: build it')).toBeUndefined();
        expect(cp.available).toBe(false);
        expect(existsSync(cp.gitDir)).toBe(false);
        expect(existsSync(`${cp.gitDir}.off`)).toBe(true);
    }, 30_000);

    it('cleans up a first snapshot that runs out of time, and does not start it again next session', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'cp-big-'));
        const home = mkdtempSync(path.join(tmpdir(), 'cp-home-'));
        writeFileSync(path.join(root, 'app.ts'), 'export const a = 1;\n');
        const cp = new ShadowCheckpoints(root, home, { firstSnapshotMs: 1 });
        expect(await cp.snapshot('Before: build it')).toBeUndefined();
        expect(cp.available).toBe(false);
        expect(existsSync(cp.gitDir)).toBe(false);

        const next = new ShadowCheckpoints(root, home);
        expect(await next.snapshot('Before: next task')).toBeUndefined();
        expect(next.available).toBe(false);
        expect(existsSync(next.gitDir)).toBe(false);
    }, 30_000);
});
