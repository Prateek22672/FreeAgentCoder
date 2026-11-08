import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ workspace: { getConfiguration: () => ({ get: () => undefined }) }, window: {}, Uri: { file: (p: string) => ({ fsPath: p }) } }));

const { didWork, expectsWork } = await import('./session');

const turn = (over: Partial<{ expectsWork: boolean; playbooks: { id: string }[]; files: Map<string, unknown>; runs: { exitCode: number | null; background: boolean }[] }> = {}) => ({
    expectsWork: true,
    playbooks: [{ id: 'web' }],
    files: new Map<string, unknown>(),
    runs: [] as { exitCode: number | null; background: boolean }[],
    ...over,
});

describe('a task that should build something and did nothing', () => {
    it('is caught: a real chat said "Done" after only writing a plan', () => {
        const t = turn();
        expect(expectsWork(t) && !didWork(t)).toBe(true);
    });

    it('counts a written file, a command that worked or a started server as work', () => {
        expect(didWork(turn({ files: new Map([['src/App.tsx', {}]]) }))).toBe(true);
        expect(didWork(turn({ runs: [{ exitCode: 0, background: false }] }))).toBe(true);
        expect(didWork(turn({ runs: [{ exitCode: null, background: true }] }))).toBe(true);
        expect(didWork(turn({ runs: [{ exitCode: 1, background: false }] }))).toBe(false);
    });

    it('leaves explanations, questions and test runs alone', () => {
        expect(expectsWork(turn({ expectsWork: false }))).toBe(false);
        expect(expectsWork(turn({ playbooks: [{ id: 'test' }] }))).toBe(false);
    });
});

describe('the file the user asked for', () => {
    it('reads what a documents request asks to be handed', async () => {
        const { wantedFiles } = await import('./session');
        expect(wantedFiles('make it a presentation in PDF format').map((w) => w.name)).toEqual(['a PDF', 'a presentation']);
        expect(wantedFiles('an excel report of my expenses').map((w) => w.name)).toEqual(['an Excel workbook']);
        expect(wantedFiles('explain this code')).toEqual([]);
    });

    it('counts only files made during the task, outside its own scripts folder', async () => {
        const { missingDeliverables, wantedFiles } = await import('./session');
        const os = await import('node:os');
        const fsp = await import('node:fs/promises');
        const nodePath = await import('node:path');
        const root = await fsp.mkdtemp(nodePath.join(os.tmpdir(), 'deliver-'));
        const since = Date.now();
        await fsp.mkdir(nodePath.join(root, '.freeagentcoder', 'scripts'), { recursive: true });
        await fsp.writeFile(nodePath.join(root, '.freeagentcoder', 'scripts', 'model.py'), 'print(1)');
        await fsp.writeFile(nodePath.join(root, '.freeagentcoder', 'scripts', 'draft.pdf'), '%PDF');
        const wanted = wantedFiles('need pdf');
        expect((await missingDeliverables(root, wanted, since)).map((w) => w.name)).toEqual(['a PDF']);
        await fsp.mkdir(nodePath.join(root, 'out'));
        await fsp.writeFile(nodePath.join(root, 'out', 'house_vs_fund.pdf'), '%PDF');
        expect(await missingDeliverables(root, wanted, since)).toEqual([]);
        await fsp.rm(root, { recursive: true, force: true });
    });
});
