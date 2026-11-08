import { describe, expect, it } from 'vitest';
import { projectOf, serverViews, steadyServers, toolOf } from './view';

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
