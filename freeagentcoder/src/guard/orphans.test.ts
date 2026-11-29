import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChildList, leftBehind, lookupScript, programName, sweepLeftBehind, type ChildrenFile, type Running } from './orphans';

describe('processes a task left running (the owner, 30 Nov)', () => {
    let dir: string;
    beforeEach(() => {
        dir = mkdtempSync(path.join(tmpdir(), 'fac-children-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const file = (host: number, children: ChildrenFile['children']): { file: string; list: ChildrenFile } => ({ file: `${host}.json`, list: { host: { pid: host, name: 'code' }, children } });

    it('names programs the way the system lists them', () => {
        expect(programName('C:\\Program Files\\Git\\bin\\bash.exe')).toBe('bash');
        expect(programName('powershell.exe')).toBe('powershell');
        expect(programName('/bin/bash')).toBe('bash');
        expect(programName('Code.exe')).toBe('code');
    });

    it('stops only what a window that is gone wrote down, while each is still the program started at that time', () => {
        const running: Running = new Map([
            // Its window (100) is gone. 201 is still its shell; 202's id now belongs to another program; 203 is the same
            // program started an hour later (the id was handed out again); 204 is not running at all.
            [201, { name: 'bash', startedAt: 1_000_000 }],
            [202, { name: 'chrome', startedAt: 1_000_000 }],
            [203, { name: 'bash', startedAt: 1_000_000 + 3_600_000 }],
            // Window 300 is still open: its server is its own business.
            [300, { name: 'code' }],
            [301, { name: 'cmd', startedAt: 5 }],
        ]);
        const { stop, done } = leftBehind(
            [
                file(100, [
                    { pid: 201, name: 'bash', startedAt: 1_000_500 },
                    { pid: 202, name: 'bash', startedAt: 1_000_500 },
                    { pid: 203, name: 'bash', startedAt: 1_000_500 },
                    { pid: 204, name: 'bash', startedAt: 1_000_500 },
                ]),
                file(300, [{ pid: 301, name: 'cmd', startedAt: 5 }]),
                file(999, [{ pid: 201, name: 'bash', startedAt: 1_000_500 }]),
            ],
            running,
            999,
        );
        expect(stop.map((c) => c.pid)).toEqual([201]);
        expect(done).toEqual(['100.json']);
    });

    it('takes a window whose process id now runs another program for gone', () => {
        const running: Running = new Map([
            [100, { name: 'svchost' }],
            [201, { name: 'powershell' }],
        ]);
        expect(leftBehind([file(100, [{ pid: 201, name: 'powershell', startedAt: 1 }])], running, 1).stop.map((c) => c.pid)).toEqual([201]);
    });

    it("keeps this window's list as its tasks start and stop processes, and closing cleanly stops what runs and removes it", () => {
        const list = new ChildList(dir, { pid: 4242, name: 'code' });
        const where = path.join(dir, '4242.json');
        list.note([{ pid: process.pid, program: 'C:\\Program Files\\Git\\bin\\bash.exe', startedAt: 10 }]);
        expect(JSON.parse(readFileSync(where, 'utf8'))).toEqual({ host: { pid: 4242, name: 'code' }, children: [{ pid: process.pid, name: 'bash', startedAt: 10 }] });
        list.note([]);
        expect(existsSync(where)).toBe(false);
        list.note([{ pid: process.pid, program: '/bin/bash', startedAt: 10 }]);
        const stopped: number[] = [];
        list.close((pid) => stopped.push(pid));
        // Only what is still running is stopped (this test's own process stands in for one, and is not really stopped).
        expect(stopped).toEqual([process.pid]);
        expect(existsSync(where)).toBe(false);
    });

    it('builds a lookup from process ids alone', () => {
        const script = lookupScript([12, 34, Number.NaN, -1]);
        expect(script).toContain("-Filter 'ProcessId=12 or ProcessId=34'");
    });

    it.skipIf(process.platform !== 'win32')('is a lookup PowerShell can read (parsed only: nothing runs)', () => {
        const out = execFileSync(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-Command', '$e = $null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:S, [ref]$null, [ref]$e); if ($e.Count) { $e | % { $_.Message } } else { "parses" }'],
            { env: { ...process.env, S: lookupScript([12, 34]) }, encoding: 'utf8' },
        );
        expect(out.trim()).toBe('parses');
    });

    it('finds a real process left by a window that is gone, and nothing of a window still open', async () => {
        // A window that has gone: a process that ran and ended. Its "server": a node process that waits.
        const gone = spawn(process.execPath, ['-e', '']);
        await new Promise((resolve) => gone.on('exit', resolve));
        const startedAt = Date.now();
        const server = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
        try {
            const child = { pid: server.pid!, name: programName(process.execPath), startedAt };
            writeFileSync(path.join(dir, `${gone.pid}.json`), JSON.stringify({ host: { pid: gone.pid, name: 'code' }, children: [child] }));
            // This test's own process stands in for a window that is still open, with the same server written down.
            writeFileSync(path.join(dir, `${process.pid}0.json`), JSON.stringify({ host: { pid: process.pid, name: programName(process.execPath) }, children: [child] }));
            const stopped: number[] = [];
            expect(await sweepLeftBehind(dir, 1, (pid) => stopped.push(pid))).toBe(1);
            expect(stopped).toEqual([server.pid]);
            expect(existsSync(path.join(dir, `${gone.pid}.json`))).toBe(false);
            expect(existsSync(path.join(dir, `${process.pid}0.json`))).toBe(true);
        } finally {
            server.kill();
        }
    });
});
