import { describe, expect, it } from 'vitest';
import type { ServerView } from '../shared/protocol';
import { FAILED_SHOWN_MS, projectOf, runningWords, serverViews, steadyServers, toolOf, withStates, type StartRecord } from './view';

describe('where each server is in its life', () => {
    const NOW = 1_800_000_000_000;
    const running: ServerView = { port: 5173, url: 'http://localhost:5173/', pid: 41, project: 'shop · client', tool: 'Vite', ours: true };
    const start = (over: Partial<StartRecord>): StartRecord => ({ pid: 90, command: 'npm run dev', cwd: 'C:\\work\\shop\\server', startedAt: NOW - 20_000, exited: false, exitCode: null, starting: false, errors: [], ...over });

    it('shows a start that has not said where it serves as Starting, and drops it once it serves', () => {
        const coming = withStates([running], [start({ starting: true })], new Set(), NOW);
        expect(coming.at(-1)).toMatchObject({ state: 'starting', project: 'shop · server', url: '', detail: 'npm run dev' });
        // Once it listens, it is the running row, not a second one.
        const up = withStates([running, { ...running, port: 4000, url: 'http://localhost:4000/', pid: 91 }], [start({ port: 4000, address: 'http://localhost:4000' })], new Set(), NOW);
        expect(up.filter((s) => s.state)).toEqual([]);
    });

    it('shows a server that stopped with an error as Failed, with why, for ten minutes', () => {
        const crashed = start({ exited: true, exitCode: 1, errors: ['Error: Cannot find module ./routes/budget'] });
        expect(withStates([], [crashed], new Set(), NOW)[0]).toMatchObject({ state: 'failed', detail: 'Error: Cannot find module ./routes/budget' });
        expect(withStates([], [{ ...crashed, startedAt: NOW - FAILED_SHOWN_MS - 1 }], new Set(), NOW)).toEqual([]);
        // Stopped before it ever served, with an error code and nothing printed.
        expect(withStates([], [start({ exited: true, exitCode: 2 })], new Set(), NOW)[0]?.detail).toBe('It stopped before it served (exit 2).');
    });

    it('never shows a server someone stopped as failed, and shows Stopping while its port still answers', () => {
        const stopped = start({ pid: 41, exited: true, exitCode: 1, address: 'http://localhost:5173', errors: ['killed'] });
        expect(withStates([running], [stopped], new Set([41]), NOW)).toEqual([{ ...running, state: 'stopping' }]);
        expect(withStates([], [stopped], new Set([41]), NOW)).toEqual([]);
        // One that served and then ended without an error was stopped, not failed.
        expect(withStates([], [start({ exited: true, exitCode: 1, address: 'http://localhost:4000' })], new Set(), NOW)).toEqual([]);
    });

    it('says in the header how many run, start and failed', () => {
        expect(runningWords([running, { ...running, state: 'starting' }, { ...running, state: 'failed' }])).toBe('1 running · 1 starting · 1 failed');
        expect(runningWords([{ ...running, state: 'stopping' }])).toBe('Stopping…');
        expect(runningWords([])).toBe('');
    });
});

// The two servers that held 5173 and 4000 after a test, as Windows reported them.
const VITE = '"node"   "C:\\Users\\Lenovo\\OneDrive\\Desktop\\new2\\client\\node_modules\\.bin\\\\..\\vite\\bin\\vite.js"';
const TSX =
    '"C:\\Program Files\\nodejs\\node.exe" --require C:\\Users\\Lenovo\\OneDrive\\Desktop\\new2\\server\\node_modules\\tsx\\dist\\preflight.cjs --import file:///C:/Users/Lenovo/OneDrive/Desktop/new2/server/node_modules/tsx/dist/loader.mjs src/index.ts';

describe('the running servers list', () => {
    it('names the project and what runs it from the command line', () => {
        expect(projectOf(VITE)).toBe('new2 · client');
        expect(toolOf(VITE)).toBe('Vite');
        expect(projectOf(TSX)).toBe('new2 · server');
        expect(toolOf(TSX)).toBe('Node (tsx)');
        expect(projectOf('node C:\\work\\shop\\server.js')).toBe('shop');
        expect(toolOf('python -m uvicorn main:app', 'python.exe')).toBe('Python (uvicorn)');
        expect(projectOf('', 'C:\\work\\portfolio')).toBe('portfolio');
    });

    it('marks the ones FreeAgentCoder started, by port or folder', () => {
        const views = serverViews(
            [
                { port: 4000, pid: 24220, command: TSX, program: 'node.exe' },
                { port: 5173, pid: 12772, command: VITE, program: 'node.exe' },
                { port: 8080, pid: 7, program: 'node.exe' },
            ],
            [{ pid: 3001, cwd: 'C:\\Users\\Lenovo\\OneDrive\\Desktop\\new2', port: 5173 }],
        );
        expect(views).toEqual([
            { port: 4000, url: 'http://localhost:4000/', pid: 24220, project: 'new2 · server', tool: 'Node (tsx)', ours: true },
            { port: 5173, url: 'http://localhost:5173/', pid: 12772, project: 'new2 · client', tool: 'Vite', ours: true },
            { port: 8080, url: 'http://localhost:8080/', pid: 7, project: 'port 8080', tool: 'Node', ours: false },
        ]);
    });
});

describe('the running servers list, kept steady', () => {
    const view = (port: number) => ({ port, url: `http://localhost:${port}/`, pid: port, project: `p${port}`, tool: 'Vite', ours: true });

    it('keeps a server a failed or short scan missed while its port still answers, and drops it once the port is free', async () => {
        const shown = [view(4000), view(5173)];
        const busy = new Set([4000, 5173]);
        const isBusy = async (port: number) => busy.has(port);
        // netstat ran out of time: nothing scanned, both still listening.
        expect((await steadyServers(shown, undefined, isBusy)).map((s) => s.port)).toEqual([4000, 5173]);
        // PowerShell ran out of time for one: the scan has only 5173.
        expect((await steadyServers(shown, [view(5173)], isBusy)).map((s) => s.port)).toEqual([4000, 5173]);
        // 4000 really stopped.
        busy.delete(4000);
        expect((await steadyServers(shown, [view(5173)], isBusy)).map((s) => s.port)).toEqual([5173]);
        // A new one appears at once; a probe that fails counts as free.
        expect((await steadyServers([view(5173)], [view(5173), view(8080)], async () => { throw new Error('no'); })).map((s) => s.port)).toEqual([5173, 8080]);
    });
});

describe('which start a listener belongs to (14 Nov: Stop said FreeAgentCoder did not start its own API)', () => {
    it('is found by port, else by its folder in the command line, whatever the slashes', async () => {
        const { recordFor } = await import('./view');
        const starts = [
            { pid: 1, cwd: String.raw`C:\Users\Public\Documents\release check\fullstack-extend`, port: 5173, command: 'npm run dev & sleep 10 curl -s http://localhost:4000/api/health' },
            { pid: 2, cwd: String.raw`D:\other`, port: 3000, command: 'npm start' },
        ];
        const api = { port: 4000, command: '"C:/Program Files/nodejs/node.exe" c:/users/public/documents/release check/fullstack-extend/server/node_modules/tsx/dist/cli.mjs watch src/index.ts' };
        expect(recordFor(api, starts)?.pid).toBe(1);
        expect(recordFor({ port: 3000, command: 'node x.js' }, starts)?.pid).toBe(2);
        expect(recordFor({ port: 8080, command: 'python -m http.server' }, starts)).toBeUndefined();
    });
});
