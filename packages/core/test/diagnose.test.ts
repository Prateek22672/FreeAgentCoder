import { describe, expect, it } from 'vitest';
import { parseBuild, parseTsc } from '../src/node/diagnose';

describe('reading what the checks printed', () => {
    it('reads tsc errors with file, line and code', () => {
        // tsc on Windows prints backslashes.
        const out = `src/routes/auth.ts(81,3): error TS2322: Type 'string | undefined' is not assignable to type 'string'.\n${String.raw`src\db.ts`}(3,20): error TS2835: Relative import paths need explicit file extensions.\nFound 2 errors.`;
        expect(parseTsc(out, 'server')).toEqual([
            { part: 'server', stage: 'types', file: 'src/routes/auth.ts', line: 81, code: 'TS2322', message: "Type 'string | undefined' is not assignable to type 'string'." },
            { part: 'server', stage: 'types', file: 'src/db.ts', line: 3, code: 'TS2835', message: 'Relative import paths need explicit file extensions.' },
        ]);
    });

    it('finds the first real error a bundler printed, with the file and line it names', () => {
        const vite = 'vite v7.1.0 building for production...\ntransforming...\n✓ 31 modules transformed.\n[vite]: Rollup failed to resolve import "zod" from "src/api.ts".\nerror during build:\nnpm error code 1';
        expect(parseBuild(vite, 'client')[0]).toMatchObject({ part: 'client', stage: 'build', file: 'src/api.ts' });
        expect(parseBuild('everything went wrong quietly', 'client')[0]!.message).toBe('everything went wrong quietly');
    });
});
