import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { detectShell, execShell, msysGroupWinPids } from '../src/node/shell';

/**
 * Commands that never end by themselves, run the way the agent runs them. A real `npm run seed` started an in-memory
 * database and never exited: under Git Bash the kill stopped only the shell (npm runs as a script there, in a new
 * Windows process whose parent had gone), so the run never came back, for 53 minutes, and Stop could not end it.
 */
const dir = mkdtempSync(path.join(tmpdir(), 'fac-leftover-'));
const script = `never-ends-${process.pid}.js`;
writeFileSync(
  path.join(dir, script),
  `const { spawn } = require('node:child_process');
// Like an in-memory database the script started and never stopped.
const db = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'pipe' });
db.stdout.on('data', () => {});
console.log('seeding failed: Trip validation failed');
console.log('Disconnected from MongoDB');`,
);
writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'leftover', version: '1.0.0', scripts: { seed: `node ${script}` } }));
const shell = detectShell();
const command = `cd "${dir.replace(/\\/g, '/')}" && npm run seed`;

/** Whether the script is still running anywhere on this computer. */
function stillRunning(): boolean {
  if (process.platform !== 'win32') {
    return execFileSync('ps', ['-eo', 'args']).toString().includes(script);
  }
  const found = execFileSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '${script.replace('.', '\\.')}' }).Count`]).toString();
  return Number(found.trim()) > 0;
}

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('a command that never ends by itself', () => {
  it('is stopped at its time-out with everything it started, and comes back', async () => {
    const started = Date.now();
    // Time for npm to start the script even on a busy machine: in a full test run it took over 6 s to print a line.
    const result = await execShell(shell, command, dir, 12_000, { signal: new AbortController().signal });
    expect(result.timedOut).toBe(true);
    expect(result.output).toContain('seeding failed: Trip validation failed');
    expect(Date.now() - started).toBeLessThan(30_000);
    await new Promise((r) => setTimeout(r, 1_500));
    expect(stillRunning()).toBe(false);
  }, 60_000);

  it('is stopped when asked, with everything it started', async () => {
    const stop = new AbortController();
    const started = Date.now();
    const run = execShell(shell, command, dir, 120_000, { signal: stop.signal });
    setTimeout(() => stop.abort(), 5_000);
    const result = await run;
    expect(result.interrupted).toBe(true);
    expect(Date.now() - started).toBeLessThan(20_000);
    await new Promise((r) => setTimeout(r, 1_500));
    expect(stillRunning()).toBe(false);
  }, 60_000);
});

describe("Git Bash's process table", () => {
  it('gives the Windows ids of one MSYS group, whatever marks a line', () => {
    const table = [
      '      PID    PPID    PGID     WINPID   TTY         UID    STIME COMMAND',
      '     2893       1    2893      24960  ?         197609 21:24:55 /usr/bin/bash',
      '     2902    2894    2893      26540  ?         197609 21:24:56 /c/Program Files/nodejs/node',
      'I    2894    2893    2893      12888  ?         197609 21:24:55 /usr/bin/bash',
      '     3001       1    3001      30001  ?         197609 21:30:00 /usr/bin/bash',
    ].join('\n');
    expect(msysGroupWinPids(table, '2893')).toEqual(['24960', '26540', '12888']);
    expect(msysGroupWinPids(table, '9999')).toEqual([]);
  });
});
