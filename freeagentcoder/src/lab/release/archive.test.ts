import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { archiveName, archiveProject, backfillArchives, writeIndex } from './archive';
import type { ReleaseReport } from './report';

const roots: string[] = [];
async function temp(): Promise<string> {
    const dir = await fs.mkdtemp(path.join(tmpdir(), 'fac-archive-'));
    roots.push(dir);
    return dir;
}
afterAll(async () => {
    for (const dir of roots) {
        await fs.rm(dir, { recursive: true, force: true });
    }
});

const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

async function put(file: string, text: string): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
}

describe('every run kept and shown (21 Nov)', () => {
    it("zips a scenario's project without node_modules and .git", async () => {
        const root = await temp();
        const project = path.join(root, 'runs', '2026-11-21T13-24', 'brief-1gram');
        await put(path.join(project, 'package.json'), '{}');
        await put(path.join(project, 'src', 'pages', 'Home.tsx'), 'export function Home() { return null; }');
        await put(path.join(project, 'dist', 'index.html'), '<!doctype html>');
        await put(path.join(project, 'node_modules', 'react', 'index.js'), 'big');
        await put(path.join(project, '.git', 'HEAD'), 'ref');
        const zip = await archiveProject(project, archiveName(path.join(root, 'reports'), '2026-11-21T13-24', 'brief-1gram'));
        expect(zip).toBeDefined();
        const entries = execFileSync(tar, ['-tf', zip!], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
        expect(entries.some((e) => e.endsWith('src/pages/Home.tsx'))).toBe(true);
        expect(entries.some((e) => e.endsWith('dist/index.html'))).toBe(true);
        expect(entries.some((e) => e.includes('node_modules'))).toBe(false);
        expect(entries.some((e) => e.includes('.git/'))).toBe(false);
    });

    it('lists every saved run on one page, newest first, with its checks, screenshots, transcript and zip', async () => {
        const root = await temp();
        const reports = path.join(root, 'reports');
        const runs = path.join(root, 'runs');
        const scenario = (runId: string, passed: boolean): ReleaseReport => ({
            runId,
            version: '0.6.9',
            startedAt: '',
            finishedAt: '',
            changes: [],
            notes: ['Ran this build of the extension.'],
            scenarios: [
                {
                    id: 'brief-1gram',
                    title: '1 Gram Jewellery Shop demo',
                    passed,
                    checks: [
                        { label: 'It builds', passed },
                        { label: 'Within 700K tokens', passed: false, warn: true, detail: '2541K tokens' },
                    ],
                    turns: 1,
                    approvals: [],
                    timedOut: false,
                    screenshots: [path.join(runId, 'brief-1gram-desktop.png')],
                    transcript: path.join(runId, 'brief-1gram.md'),
                    tokens: 2_541_000,
                    minutes: 14.2,
                    steps: 107,
                    requests: 120,
                    pauses: 4,
                    models: ['NVIDIA · nemotron'],
                },
            ],
        });
        await put(path.join(reports, '2026-11-15T11-52.json'), JSON.stringify(scenario('2026-11-15T11-52', false)));
        await put(path.join(reports, '2026-11-21T13-24.json'), JSON.stringify(scenario('2026-11-21T13-24', true)));
        // An earlier run's project still in its folder: zipped by the backfill.
        await put(path.join(runs, '2026-11-15T11-52', 'brief-1gram', 'package.json'), '{}');
        expect(await backfillArchives(reports, runs)).toBe(1);
        const page = await fs.readFile(await writeIndex(reports, runs), 'utf8');
        expect(page.indexOf('2026-11-21 13:24')).toBeLessThan(page.indexOf('2026-11-15 11:52'));
        expect(page).toContain('PASS');
        expect(page).toContain('FAIL');
        expect(page).toContain('2.54M');
        expect(page).toContain('2541K tokens');
        expect(page).toContain('href="2026-11-15T11-52/brief-1gram-project.zip"');
        expect(page).toContain('src="2026-11-21T13-24/brief-1gram-desktop.png"');
        expect(page).toContain('href="2026-11-21T13-24/brief-1gram.md"');
    });
});
