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
