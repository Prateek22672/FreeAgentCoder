import { describe, expect, it } from 'vitest';
import { outputSummary } from './commandSummary';

describe('a command in one line', () => {
    it("gives curl's answer, not its progress meter or -v chatter", () => {
        // As the user's habit tracker check printed it.
        const meter = [
            '  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current',
            '                                 Dload  Upload   Total   Spent    Left  Speed',
            '100    13  100    13    0     0   1735      0 --:--:-- --:--:-- --:--:--  1857{"habits":[]}',
        ].join('\n');
        expect(outputSummary(meter, 0)).toBe('{"habits":[]}');
        const verbose = [
            'Note: Unnecessary use of -X or --request, GET is already inferred.',
            '* Host localhost:4000 was resolved.',
            '* IPv6: ::1',
            '  % Total    % Received % Xferd  Average Speed   Time    Time     Time  Current',
            '  0     0    0     0    0     0      0      0 --:--:-- --:--:-- --:--:--     0{"habits":[]}* Connection #0 to host localhost left intact',
            '> GET /api/habits HTTP/1.1',
            '< HTTP/1.1 200 OK',
        ].join('\n');
        expect(outputSummary(verbose, 0)).toBe('{"habits":[]}');
    });

    it('gives a build its result and a failure its error', () => {
        const built = '> client@0.0.0 build\n> tsc -b && vite build\n\nvite v8.3.5 building client environment for production...\n✓ 1950 modules transformed.\ndist/index.html   0.45 kB\n✓ built in 2.30s\n';
        expect(outputSummary(built, 0)).toBe('✓ built in 2.30s');
        const broken = "> client@0.0.0 build\n> tsc -b && vite build\n\nsrc/pages/PackingWorkspace.tsx(7,3): error TS6133: 'Square' is declared but its value is never read.\nsrc/pages/PackingWorkspace.tsx(16,3): error TS6133: 'ChevronUp' is declared but its value is never read.";
        expect(outputSummary(broken, 2)).toBe("src/pages/PackingWorkspace.tsx(7,3): error TS6133: 'Square' is declared but its value is never read.");
        expect(outputSummary('npm error Missing script: "build"\nnpm error\nnpm error To see a list of scripts, run:\nnpm error   npm run', 1)).toBe('npm error Missing script: "build"');
    });

    it("gives a dev server's address, and is short", () => {
        expect(outputSummary('> client@0.0.0 dev\n> vite\n\n  VITE v8.3.5  ready in 739 ms\n\n  ➜  Local:   http://localhost:5174/\n  ➜  Network: use --host to expose', null)).toBe('Local: http://localhost:5174/');
        expect(outputSummary('Connected to MongoDB\nAPI listening on port 4000', null)).toBe('API listening on port 4000');
        expect(outputSummary('[0] API listening on port 4000\n[1]   ➜  Local:   http://localhost:5173/\n[1]   ➜  Network: use --host to expose', null)).toBe('Local: http://localhost:5173/');
        expect(outputSummary('x'.repeat(300), 0)).toHaveLength(120);
        expect(outputSummary('', 0)).toBe('');
        expect(outputSummary('Exit code: 0\n(no output)', 0)).toBe('');
    });
});
