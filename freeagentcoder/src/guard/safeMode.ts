import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

/**
 * A start that keeps failing (the owner, 30 Nov: "a guard that monitors glitches, loops and faults"). Each start of
 * FreeAgentCoder is written down as it begins and crossed out when it has finished; one that threw, or whose window died
 * while it ran, is a failed start. Three failed in ten minutes and the next start is a safe one: the optional extras
 * (Fyx beside VS Code, the guard's sweeps) are left out, and the person is told once, in plain words. A start that
 * works does not end it: the failures age out after ten minutes, and the start after that is a normal one again.
 */

export const STARTS_FILE = 'guard-starts.json';
const WINDOW_MS = 10 * 60_000;
const FAILURES = 3;

export interface Starts {
    /** When a start failed. */
    failed: number[];
    /** Starts under way: the window's process (the extension host) and when it began. */
    pending: { pid: number; at: number }[];
    /** When the person was told about a safe start, so a run of failures is told once. */
    told?: number;
}

export function readStarts(file: string): Starts {
    try {
        const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<Starts>;
        return {
            failed: Array.isArray(raw.failed) ? raw.failed.filter((at) => Number.isFinite(at)) : [],
            pending: Array.isArray(raw.pending) ? raw.pending.filter((p) => !!p && Number.isInteger(p.pid) && Number.isFinite(p.at)) : [],
            ...(Number.isFinite(raw.told) ? { told: raw.told } : {}),
        };
    } catch {
        return { failed: [], pending: [] };
    }
}

function writeStarts(file: string, starts: Starts): void {
    try {
        mkdirSync(path.dirname(file), { recursive: true });
        const temporary = `${file}.${process.pid}.tmp`;
        writeFileSync(temporary, JSON.stringify(starts), 'utf8');
        renameSync(temporary, file);
    } catch {
        // Without the file every start is a normal one, as before the guard.
    }
}

/**
 * A start begins: whether it is a safe one, and whether to say so (once a run of failures). A start left under way by a
 * window that has gone since died while starting, and counts as failed; one still under way elsewhere is another
 * window starting now, and is left alone.
 */
export function beginStart(file: string, pid: number, now: number, alive: (pid: number) => boolean): { safe: boolean; tell: boolean } {
    const starts = readStarts(file);
    const others = starts.pending.filter((p) => p.pid !== pid && now - p.at < WINDOW_MS);
    const died = others.filter((p) => !alive(p.pid)).map((p) => p.at);
    const failed = [...starts.failed, ...died].filter((at) => now - at < WINDOW_MS).sort((a, b) => a - b);
    const safe = failed.length >= FAILURES;
    const tell = safe && !(starts.told !== undefined && starts.told >= failed[0]!);
    const told = tell ? now : starts.told;
    writeStarts(file, { failed, pending: [...others.filter((p) => alive(p.pid)), { pid, at: now }], ...(told === undefined ? {} : { told }) });
    return { safe, tell };
}

/** The start has finished: crossed out, and written down as failed when it threw. */
export function endStart(file: string, pid: number, now: number, threw: boolean): void {
    const starts = readStarts(file);
    writeStarts(file, { ...starts, pending: starts.pending.filter((p) => p.pid !== pid), failed: threw ? [...starts.failed, now] : starts.failed });
}

/** Whether a process with this id is running. */
export function processAlive(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'EPERM';
    }
}

let safe = false;

/** This window started in safe mode: the optional extras stay off until the next start. */
export function inSafeMode(): boolean {
    return safe;
}

export function setSafeMode(on: boolean): void {
    safe = on;
}
