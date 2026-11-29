import { execFile, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Processes a task started (dev servers, watchers, test runners in the background) left running after VS Code has gone
 * (the owner, 30 Nov). The session stops them as VS Code closes; a window that crashed or was killed never got to. So
 * each window keeps the list of what its tasks have running in a file of its own, removed when it closes cleanly. A
 * file still there from a window that is gone is one that did not: at the next start its processes are stopped, but
 * only the ones written down, and only while each is still the program we started, started when we started it. A
 * process id Windows has handed to something else since is never touched.
 */

export const CHILDREN_DIR = 'guard-children';
/** How far a process's own start time may be from the time we wrote down for it. */
const SAME_START_MS = 2 * 60_000;

export interface Child {
    pid: number;
    /** The program's name, as the system lists it: "bash", "powershell", "cmd" ("bash.exe" is "bash"). */
    name: string;
    startedAt: number;
}

export interface ChildrenFile {
    /** The window that started them: its extension host's process. */
    host: { pid: number; name: string };
    children: Child[];
}

/** What is running under a process id now: its program's name and, where the system says, when it started. */
export type Running = Map<number, { name: string; startedAt?: number }>;

/** A program's name for comparing: no folder, no ".exe", any case. */
export function programName(file: string): string {
    return path.basename(file.replace(/\\/g, '/')).replace(/\.exe$/i, '').toLowerCase();
}

/**
 * Which written-down processes to stop now: those of windows that are gone (their process is not running, or another
 * program has its id), each still the same program started at the same time. Also the files that are done with.
 */
export function leftBehind(files: { file: string; list: ChildrenFile }[], running: Running, ourPid: number): { stop: Child[]; done: string[] } {
    const stop: Child[] = [];
    const done: string[] = [];
    for (const { file, list } of files) {
        if (list.host.pid === ourPid) {
            continue;
        }
        const host = running.get(list.host.pid);
        if (host && host.name === list.host.name) {
            // That window is still open: its processes are its own business.
            continue;
        }
        done.push(file);
        for (const child of list.children) {
            const now = running.get(child.pid);
            const same = now && now.name === child.name && (now.startedAt === undefined || Math.abs(now.startedAt - child.startedAt) <= SAME_START_MS);
            if (same) {
                stop.push(child);
            }
        }
    }
    return { stop, done };
}

function readChildren(file: string): ChildrenFile | undefined {
    try {
        const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<ChildrenFile>;
        const host = raw.host;
        if (!host || !Number.isInteger(host.pid) || typeof host.name !== 'string' || !Array.isArray(raw.children)) {
            return undefined;
        }
        const children = raw.children.filter((c) => !!c && Number.isInteger(c.pid) && c.pid > 0 && typeof c.name === 'string' && Number.isFinite(c.startedAt));
        return { host, children };
    } catch {
        return undefined;
    }
}

/** This window's list of what its tasks have running. */
export class ChildList {
    private readonly file: string;
    private written = '';
    private tracked: Child[] = [];

    constructor(
        dir: string,
        private readonly host = { pid: process.pid, name: programName(process.execPath) },
    ) {
        this.file = path.join(dir, `${host.pid}.json`);
    }

    /** What the tasks have running now; written only when it changed, and the file removed when nothing runs. */
    note(children: { pid: number; program: string; startedAt: number }[]): void {
        this.tracked = children.map((c) => ({ pid: c.pid, name: programName(c.program), startedAt: c.startedAt }));
        const json = JSON.stringify(this.tracked);
        if (json === this.written) {
            return;
        }
        this.written = json;
        try {
            if (!this.tracked.length) {
                rmSync(this.file, { force: true });
                return;
            }
            mkdirSync(path.dirname(this.file), { recursive: true });
            const temporary = `${this.file}.tmp`;
            writeFileSync(temporary, JSON.stringify({ host: this.host, children: this.tracked } satisfies ChildrenFile), 'utf8');
            renameSync(temporary, this.file);
        } catch {
            // Best effort: a process missing from the list is only one the next start cannot clean up.
        }
    }

    /** VS Code is closing: what is still running is stopped, and the file goes, which marks a clean close. */
    close(stop: (pid: number) => void = stopNow): void {
        for (const child of this.tracked) {
            if (isRunning(child.pid)) {
                stop(child.pid);
            }
        }
        this.tracked = [];
        try {
            rmSync(this.file, { force: true });
        } catch {
            // The next start finds the processes gone and removes it.
        }
    }
}

function isRunning(pid: number): boolean {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === 'EPERM';
    }
}

/** Stops a process and what it started, before VS Code's last moment is up. */
function stopNow(pid: number): void {
    if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5_000 });
        return;
    }
    for (const target of [-pid, pid]) {
        try {
            process.kill(target, 'SIGTERM');
            return;
        } catch {
            // Not a group leader, or gone already.
        }
    }
}

/** The PowerShell that lists these process ids with their program and start time (ms since 1970), one "pid|name|start" a line. */
export function lookupScript(pids: number[]): string {
    const filter = pids.filter((pid) => Number.isInteger(pid) && pid > 0).map((pid) => `ProcessId=${pid}`).join(' or ');
    return [
        `Get-CimInstance Win32_Process -Filter '${filter}' -ErrorAction SilentlyContinue`,
        "ForEach-Object { '{0}|{1}|{2}' -f $_.ProcessId, $_.Name, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }",
    ].join(' | ');
}

/** What runs under these ids now; undefined where that could not be told, and then nothing is stopped or forgotten. */
function lookup(pids: number[]): Promise<Running | undefined> {
    const running: Running = new Map();
    const windows = process.platform === 'win32';
    const [file, args] = windows ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', lookupScript(pids)]] : ['ps', ['-o', 'pid=,comm=', '-p', pids.join(',')]];
    return new Promise((resolve) => {
        execFile(file, args, { windowsHide: true, timeout: 30_000 }, (error, stdout) => {
            // ps says 1 when none of the ids is running; anything else is a failure to look.
            if (error && (windows || error.code !== 1)) {
                resolve(undefined);
                return;
            }
            for (const line of String(stdout ?? '').split(/\r?\n/)) {
                const parts = process.platform === 'win32' ? line.trim().split('|') : (/^\s*(\d+)\s+(.+)$/.exec(line)?.slice(1) ?? []);
                const pid = Number(parts[0]);
                if (Number.isInteger(pid) && parts[1]) {
                    const startedAt = Number(parts[2]);
                    running.set(pid, { name: programName(parts[1].trim()), ...(Number.isFinite(startedAt) && parts[2] ? { startedAt } : {}) });
                }
            }
            resolve(running);
        });
    });
}

/** Stops what windows that did not close cleanly left running; resolves with how many were stopped. */
export async function sweepLeftBehind(dir: string, ourPid = process.pid, stop: (pid: number) => void = stopNow): Promise<number> {
    let names: string[];
    try {
        names = readdirSync(dir).filter((name) => /^\d+\.json$/.test(name));
    } catch {
        return 0;
    }
    const files = names.flatMap((name) => {
        const list = readChildren(path.join(dir, name));
        return list ? [{ file: path.join(dir, name), list }] : [];
    });
    const others = files.filter((f) => f.list.host.pid !== ourPid);
    if (!others.length) {
        return 0;
    }
    const running = await lookup([...new Set(others.flatMap((f) => [f.list.host.pid, ...f.list.children.map((c) => c.pid)]))]);
    if (!running) {
        return 0;
    }
    const { stop: stale, done } = leftBehind(others, running, ourPid);
    for (const child of stale) {
        stop(child.pid);
    }
    for (const file of done) {
        try {
            rmSync(file, { force: true });
        } catch {
            // Tried again at the next start.
        }
    }
    return stale.length;
}
