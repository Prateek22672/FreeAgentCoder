import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { beginStart, endStart, readStarts, STARTS_FILE } from './safeMode';

const minute = 60_000;
const allAlive = () => true;

describe('a start that keeps failing comes back as a safe one (the owner, 30 Nov: loops and faults)', () => {
    let file: string;
    beforeEach(() => {
        file = path.join(mkdtempSync(path.join(tmpdir(), 'fac-starts-')), STARTS_FILE);
    });
    afterEach(() => rmSync(path.dirname(file), { recursive: true, force: true }));

    /** A start in window `pid` at `at` that threw. */
    const failedStart = (pid: number, at: number) => {
        const start = beginStart(file, pid, at, allAlive);
        endStart(file, pid, at + 1_000, true);
        return start;
    };

    it('starts normally after two failures, safely after three in ten minutes, and says so once', () => {
        expect(failedStart(1, 0).safe).toBe(false);
        expect(failedStart(1, minute).safe).toBe(false);
        expect(failedStart(1, 2 * minute).safe).toBe(false);
        expect(beginStart(file, 1, 3 * minute, allAlive)).toEqual({ safe: true, tell: true });
        endStart(file, 1, 3 * minute, true);
        // Still failing: still safe, not said again.
        expect(beginStart(file, 1, 4 * minute, allAlive)).toEqual({ safe: true, tell: false });
        endStart(file, 1, 4 * minute, false);
    });

    it('starts normally again once the failures are older than ten minutes', () => {
        failedStart(1, 0);
        failedStart(1, minute);
        failedStart(1, 2 * minute);
        expect(beginStart(file, 1, 12 * minute + 1_001, allAlive).safe).toBe(false);
    });

    it('takes a window that died while starting for a failed start, and leaves a window starting now alone', () => {
        failedStart(1, 0);
        failedStart(1, minute);
        // Window 7 began and never finished: its process has gone.
        beginStart(file, 7, 2 * minute, allAlive);
        expect(beginStart(file, 8, 3 * minute, (pid) => pid !== 7).safe).toBe(true);

        // Window 9 is starting right now in another VS Code: not a failure.
        const fresh = path.join(path.dirname(file), 'other.json');
        beginStart(fresh, 9, 0, allAlive);
        expect(beginStart(fresh, 10, minute, allAlive).safe).toBe(false);
        expect(readStarts(fresh).pending.map((p) => p.pid)).toEqual([9, 10]);
    });

    it('crosses out a start that worked', () => {
        beginStart(file, 3, 0, allAlive);
        endStart(file, 3, 1_000, false);
        expect(readStarts(file)).toEqual({ failed: [], pending: [] });
    });

    it('tells again for a new run of failures', () => {
        for (const at of [0, 1, 2]) {
            failedStart(1, at * minute);
        }
        expect(beginStart(file, 1, 3 * minute, allAlive).tell).toBe(true);
        endStart(file, 1, 3 * minute, false);
        for (const at of [30, 31, 32]) {
            failedStart(1, at * minute);
        }
        expect(beginStart(file, 1, 33 * minute, allAlive)).toEqual({ safe: true, tell: true });
    });
});
