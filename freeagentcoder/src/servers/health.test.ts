import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { changedSinceStart, proxiedApiPort, reloadsByItself } from './health';

const dir = mkdtempSync(path.join(tmpdir(), 'fac-health-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('whether a server reloads changed files by itself', () => {
    const app = path.join(dir, 'app');
    mkdirSync(app, { recursive: true });
    writeFileSync(path.join(app, 'package.json'), JSON.stringify({ scripts: { start: 'node server.js', dev: 'nodemon server.js', both: 'concurrently "npm:dev" "npm:web"' } }));

    it('knows watchers, and plain runs that need a restart', async () => {
        expect(await reloadsByItself('npx vite --port 5173', app)).toBe(true);
        expect(await reloadsByItself('npm run dev', app)).toBe(true);
        expect(await reloadsByItself('node --watch server.js', app)).toBe(true);
        expect(await reloadsByItself('npx tsx watch src/index.ts', app)).toBe(true);
        expect(await reloadsByItself('node server.js', app)).toBe(false);
        expect(await reloadsByItself('npm start', app)).toBe(false);
        expect(await reloadsByItself('python app.py', app)).toBe(false);
    });

    it('says nothing when it cannot tell', async () => {
        expect(await reloadsByItself('npm run both', app)).toBeUndefined();
        expect(await reloadsByItself('npm run missing', app)).toBeUndefined();
        expect(await reloadsByItself('./run.sh', app)).toBeUndefined();
    });
});

describe('files changed since a server started', () => {
    it('lists code under its folder changed after the start, newest first, and nothing else', async () => {
        const server = path.join(dir, 'proj', 'server');
        mkdirSync(path.join(server, 'node_modules', 'x'), { recursive: true });
        const started = Date.now() - 60_000;
        const before = path.join(server, 'old.js');
        const after = path.join(server, 'app.js');
        const mod = path.join(server, 'node_modules', 'x', 'index.js');
        const elsewhere = path.join(dir, 'proj', 'client', 'main.tsx');
        mkdirSync(path.dirname(elsewhere), { recursive: true });
        for (const file of [before, after, mod, elsewhere]) {writeFileSync(file, '');}
        utimesSync(before, new Date(started - 30_000), new Date(started - 30_000));
        expect(await changedSinceStart(server, started, [before, after, mod, elsewhere])).toEqual(['app.js']);
    });
});

describe("a site's API through its dev proxy", () => {
    it('finds the port Vite sends /api to', async () => {
        const client = path.join(dir, 'site');
        mkdirSync(client, { recursive: true });
        writeFileSync(path.join(client, 'vite.config.ts'), "export default { server: { proxy: { '/api': 'http://localhost:4000' } } };");
        expect(await proxiedApiPort(client)).toBe(4000);
        expect(await proxiedApiPort(path.join(dir, 'app'))).toBeUndefined();
    });
});
