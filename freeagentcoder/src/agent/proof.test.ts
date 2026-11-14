import { describe, expect, it } from 'vitest';
import { proofOf } from './proof';

const run = (command: string, seq: number, exitCode: number | null = 0) => ({ command, exitCode, background: false, seq });

describe('the proof a task ends with', () => {
    it('shows each check by its latest run, in a fixed order, from what really ran', () => {
        const proof = proofOf([run('npm run build', 3, 1), run('npx tsc --noEmit', 4), run('npm run build', 5), run('diagnose: server start', 6), run('check_api', 7)], 2);
        expect(proof).toEqual([
            { label: 'Types', ok: true },
            { label: 'Build', ok: true },
            { label: 'Server starts', ok: true },
            { label: 'API', ok: true },
        ]);
    });

    it('marks a check that ran before the last change, and names a failure', () => {
        const proof = proofOf([run('npx vitest run', 2, 1), run('npm run build', 3)], 5);
        expect(proof).toEqual([
            { label: 'Tests', ok: false, stale: true, detail: 'exit 1' },
            { label: 'Build', ok: true, stale: true },
        ]);
    });

    it('adds the browser checks, and is empty when nothing was checked', () => {
        expect(proofOf([], 4, { page: { ok: true, seq: 4 }, pressed: { ok: false, seq: 4, problems: '2 problems' } })).toEqual([
            { label: 'Page loads', ok: true },
            { label: 'Buttons pressed', ok: false, detail: '2 problems' },
        ]);
        expect(proofOf([run('npm install', 1), run('npm run dev', 2)], 2)).toEqual([]);
    });
});
