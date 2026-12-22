import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { dangerousReason } from '@agentic/core';
import { ShadowCheckpoints } from '@agentic/core/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { canLoseWork, whatIsAtStake } from './atStake';

/** The 22 Dec shape: a repository holding the client, and a backend folder that was never committed. */
describe('what a command would lose', () => {
    let root = '';
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });

    beforeAll(() => {
        root = mkdtempSync(path.join(tmpdir(), 'stake-'));
        mkdirSync(path.join(root, 'client'));
        mkdirSync(path.join(root, 'backend'));
        writeFileSync(path.join(root, 'client', 'a.js'), 'a');
        writeFileSync(path.join(root, 'backend', 'server.js'), 'server');
        writeFileSync(path.join(root, 'backend', 'model.js'), 'model');
        git('init', '-q');
        git('config', 'user.email', 't@t');
        git('config', 'user.name', 't');
        git('add', 'client');
        git('commit', '-q', '-m', 'client');
    });
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it('says the folder has no copy in git, also after a cd', async () => {
        expect(await whatIsAtStake('rm -rf backend', root)).toBe('This deletes the folder "backend" (2 files). Git has no copy of any of them. No copy of it could be saved, so this cannot be undone.');
        expect(await whatIsAtStake(`cd "${root}" && rm -rf "${path.join(root, 'backend').replace(/\\/g, '/')}"`, root)).toContain('Git has no copy of any of them');
        expect(await whatIsAtStake('rm -rf client', root)).toContain('Git has a copy of them');
        expect(await whatIsAtStake('rm -rf nothing-here', root)).toBe('');
    });

    it('says git restore throws away uncommitted work', async () => {
        writeFileSync(path.join(root, 'client', 'a.js'), 'changed by hand');
        expect(await whatIsAtStake('git restore .', root)).toContain('including anything you changed yourself');
    });

    it('knows which commands can lose work', () => {
        for (const command of ['rm -rf x', 'cd a && git restore .', 'git reset --hard', 'git clean -fd', 'Remove-Item x -Recurse', 'rmdir /s /q x']) {
            expect(canLoseWork(command), command).toBe(true);
        }
        for (const command of ['npm run build', 'git status', 'git restore src/a.js', 'ls -la']) {
            expect(canLoseWork(command), command).toBe(false);
        }
        expect(dangerousReason('pkill -f ControlCe')).toContain('by name');
    });

    it('promises a copy only when one is really there, and the copy brings the backend back', async () => {
        const home = mkdtempSync(path.join(tmpdir(), 'stake-shadow-'));
        const shadow = new ShadowCheckpoints(root, home);
        const sha = (await shadow.save('Before: rm -rf backend'))!;
        // Nothing changed since: the same checkpoint still holds it.
        expect(await shadow.save('again')).toBe(sha);
        const copy = { holds: (folder: string) => shadow.files(sha, folder) };
        expect(await whatIsAtStake('rm -rf backend', root, copy)).toContain('Git has no copy of any of them. A copy was saved just now.');
        rmSync(path.join(root, 'backend'), { recursive: true, force: true });
        expect((await shadow.restore(sha)).restored).toBe(true);
        expect(await whatIsAtStake('rm -rf backend', root)).toContain('(2 files)');
        rmSync(home, { recursive: true, force: true });
    }, 60_000);

    it('says it cannot be undone for a folder with its own git, which a checkpoint does not copy', async () => {
        const own = path.join(root, 'server');
        mkdirSync(own);
        writeFileSync(path.join(own, 'index.js'), 'x');
        const inside = (...args: string[]) => execFileSync('git', args, { cwd: own, stdio: 'pipe' });
        inside('init', '-q');
        inside('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'empty');
        const home = mkdtempSync(path.join(tmpdir(), 'stake-shadow-'));
        const shadow = new ShadowCheckpoints(root, home);
        const sha = (await shadow.save('Before'))!;
        const said = await whatIsAtStake('rm -rf server', root, { holds: (folder) => shadow.files(sha, folder) });
        expect(said).toContain('cannot be undone');
        rmSync(home, { recursive: true, force: true });
    }, 60_000);
});
