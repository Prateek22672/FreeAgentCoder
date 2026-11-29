import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appendGuardEvent, GUARD_LOG, GUARD_LOG_SIZE, isGuardPlace, logGuard, logGuardError, ourFrame, readGuardLog, useGuardLog } from './guardLog';

describe("the guard's log (the owner, 30 Nov: see on the admin what testers' devices ran into)", () => {
    let dir: string;
    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), 'fac-guard-log-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it('is written in the shared format, the last 200 kept', () => {
        const file = path.join(dir, GUARD_LOG);
        for (let i = 0; i < GUARD_LOG_SIZE + 5; i++) {
            appendGuardEvent(file, 'fac', '0.7.0', { kind: 'error', where: 'session.ts:212', at: 1_000 + i });
        }
        const saved = JSON.parse(readFileSync(file, 'utf8'));
        expect(Object.keys(saved)).toEqual(['product', 'version', 'events']);
        expect(saved.product).toBe('fac');
        expect(saved.events).toHaveLength(GUARD_LOG_SIZE);
        expect(saved.events[0]).toEqual({ kind: 'error', where: 'session.ts:212', at: 1_005 });
    });

    it('starts afresh with a new version, so old events are not counted against it', () => {
        const file = path.join(dir, GUARD_LOG);
        appendGuardEvent(file, 'fac', '0.7.0', { kind: 'stuck', where: 'model', at: 1 });
        appendGuardEvent(file, 'fac', '0.7.1', { kind: 'crash', where: 'activate', at: 2 });
        expect(readGuardLog(file)).toEqual({ product: 'fac', version: '0.7.1', events: [{ kind: 'crash', where: 'activate', at: 2 }] });
    });

    it('never keeps a path or words as the place: anything not a file:line or a rule name becomes "unknown"', () => {
        const file = path.join(dir, GUARD_LOG);
        appendGuardEvent(file, 'fac', '0.7.0', { kind: 'error', where: 'C:\\Users\\ravi\\shop\\api.ts:4', at: 1 });
        appendGuardEvent(file, 'fac', '0.7.0', { kind: 'error', where: 'make me a tuition app', at: 2 });
        expect(readGuardLog(file)!.events.map((e) => e.where)).toEqual(['unknown', 'unknown']);
        expect(isGuardPlace('extension.js:1:48211')).toBe(true);
        expect(isGuardPlace('tool:run_command')).toBe(true);
        expect(isGuardPlace('/home/ravi/x.ts:3')).toBe(false);
    });

    it('takes the first frame of our own code, by file name only, with the column in a bundle', () => {
        const root = 'C:\\Users\\Ravi Kumar\\.vscode\\extensions\\prateekkoratala.freeagentcoder-0.7.0';
        const stack = [
            'TypeError: Cannot read properties of undefined',
            '    at Object.readFileSync (node:fs:441:20)',
            `    at helper (${root}\\node_modules\\some-lib\\index.js:10:3)`,
            '    at C:\\Users\\Ravi Kumar\\.vscode\\extensions\\another.extension-1.0.0\\out\\main.js:5:9',
            `    at Controller.dispatch (${root}\\dist\\extension.js:1:48211)`,
            '    at async Promise.all (index 0)',
        ].join('\n');
        expect(ourFrame(stack, root)).toBe('extension.js:1:48211');
        // Source files (tests and debug runs) give their line; a file URL is read as its path.
        const posixRoot = '/home/ravi kumar/fac';
        const source = `Error: x\n    at run (file:///home/ravi%20kumar/fac/src/agent/session.ts:212:14)\n    at /home/ravi kumar/fac/src/controller.ts:90:1`;
        expect(ourFrame(source, posixRoot)).toBe('session.ts:212');
        expect(ourFrame('Error: from someone else\n    at x (/elsewhere/a.js:1:1)', posixRoot)).toBeUndefined();
        expect(ourFrame(undefined, posixRoot)).toBeUndefined();
    });

    it('notes the same kind in the same place once in ten seconds, so a loop cannot push everything else out', () => {
        useGuardLog('0.7.0', dir, dir);
        logGuard('error', 'session.ts:212', 100_000);
        logGuard('error', 'session.ts:212', 105_000);
        logGuard('stuck', 'model', 105_000);
        logGuard('error', 'session.ts:212', 111_000);
        expect(readGuardLog(path.join(dir, GUARD_LOG))!.events.map((e) => `${e.kind} ${e.at}`)).toEqual(['error 100000', 'stuck 105000', 'error 111000']);
    });

    it('logs an error from our own code by where it came from, never its message, and leaves other code alone', () => {
        useGuardLog('0.7.0', path.resolve(__dirname, '..', '..'), dir);
        const ours = new Error('could not read C:\\Users\\ravi\\secret-project\\notes.txt');
        logGuardError(ours);
        const someoneElses = new Error('theirs');
        someoneElses.stack = 'Error: theirs\n    at x (/elsewhere/a.js:1:1)';
        logGuardError(someoneElses);
        logGuardError(someoneElses, 'crash', 'activate');
        const text = readFileSync(path.join(dir, GUARD_LOG), 'utf8');
        const events = readGuardLog(path.join(dir, GUARD_LOG))!.events;
        expect(events.map((e) => e.kind)).toEqual(['error', 'crash']);
        expect(events[0]!.where).toMatch(/^guardLog\.test\.ts:\d+$/);
        expect(events[1]!.where).toBe('activate');
        expect(text).not.toMatch(/ravi|secret|Users|[\\/]/);
    });
});
