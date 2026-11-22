import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({}));

const spawned: { program: string; args: string[]; env: NodeJS.ProcessEnv }[] = [];
vi.mock('node:child_process', () => ({
    spawn: (program: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
        spawned.push({ program, args, env: options.env });
        return { unref: () => undefined };
    },
}));

describe('Fyx beside VS Code', () => {
    const now = 1_800_000_000_000;

    it('counts as running only while its own heartbeat is fresh, never the full app’s', async () => {
        const { companionRunning } = await import('./companion');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-companion-'));
        expect(companionRunning(dir, now)).toBe(false);
        fs.writeFileSync(path.join(dir, 'fyx-alive'), String(now));
        expect(companionRunning(dir, now)).toBe(false);
        fs.writeFileSync(path.join(dir, 'fyx-companion-alive'), String(now - 30_000));
        expect(companionRunning(dir, now)).toBe(true);
        expect(companionRunning(dir, now + 120_000)).toBe(false);
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('stays closed once the person closes it, until VS Code starts again (22 Nov)', async () => {
        const { closedByPerson } = await import('./companion');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-closed-'));
        const session = now - 10 * 60_000;
        expect(closedByPerson(dir, session, now)).toBe(false);
        const file = path.join(dir, 'fyx-companion-closed');
        fs.writeFileSync(file, '');
        // Closed in this sitting.
        fs.utimesSync(file, (now - 60_000) / 1000, (now - 60_000) / 1000);
        expect(closedByPerson(dir, session, now)).toBe(true);
        // Closed yesterday, VS Code started this morning: it comes back.
        fs.utimesSync(file, (now - 20 * 3_600_000) / 1000, (now - 20 * 3_600_000) / 1000);
        expect(closedByPerson(dir, session, now)).toBe(false);
        // Closed, then the window reloaded a minute later: still closed.
        fs.utimesSync(file, (now - 2 * 60_000) / 1000, (now - 2 * 60_000) / 1000);
        expect(closedByPerson(dir, now - 60_000, now)).toBe(true);
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('is offered nowhere without a download or a test copy', async () => {
        const { companionState } = await import('./companion');
        const context = { globalState: { get: () => true } } as never;
        expect(companionState(context).available).toBe(false);
    });

    it('starts as Electron, not as Node: VS Code’s ELECTRON_RUN_AS_NODE is taken out', async () => {
        vi.resetModules();
        const program = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-program-')), 'Fyx-Companion.exe');
        fs.writeFileSync(program, '');
        vi.stubGlobal('__FYX_COMPANION__', program);
        vi.doMock('./offer', () => ({ fyxInstalled: () => false }));
        vi.doMock('./desktop', () => ({ COMPANION_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-dir-')) }));
        const before = process.env.ELECTRON_RUN_AS_NODE;
        process.env.ELECTRON_RUN_AS_NODE = '1';
        const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
        Object.defineProperty(process, 'platform', { value: 'win32' });
        try {
            const { ensureCompanion } = await import('./companion');
            ensureCompanion({ globalState: { get: () => true }, globalStorageUri: { fsPath: os.tmpdir() } } as never);
            expect(spawned).toHaveLength(1);
            expect(spawned[0]!.program).toBe(program);
            expect(spawned[0]!.args).toEqual(['--companion', '--parent', String(process.pid)]);
            expect(spawned[0]!.env.ELECTRON_RUN_AS_NODE).toBeUndefined();
        } finally {
            Object.defineProperty(process, 'platform', platform);
            if (before === undefined) {
                delete process.env.ELECTRON_RUN_AS_NODE;
            } else {
                process.env.ELECTRON_RUN_AS_NODE = before;
            }
            vi.unstubAllGlobals();
        }
    });
});
