import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import * as path from 'node:path';
import { toolError, type Tool, type ToolContext, type ToolResult } from '../tools/types';
import { cookieJarsIn, cookieReadMistake, CURL_JAR_HEADER, hideCookies } from '../util/cookies';
import { extractsBigArchive, sdkGuard, withSdksOnPath } from './sdks';
import { commandFolder, expectedPort, forgetServer, knownServers, portOf, portOwner, rememberServer, stopPid, withoutFolderFlag } from './servers';
import { killAllMistake, loginMistake, prismaSqliteMistake, scaffoldMistake, toolchainMistake, nestedProjectMistake, typecheckThatChecks } from './toolchain-mistakes';
import { moveToTrash, plainDelete } from './trash';
import { zipCommandMistake } from './zip';
import { gitMistake } from './git-guard';
import { collapseCarriageReturns, stripAnsi, truncateMiddle } from '../util/text';

export interface ShellInfo {
  kind: 'bash' | 'powershell' | 'sh' | 'cmd';
  path: string;
  label: string;
}

/**
 * Models know bash far better than PowerShell, so on Windows we use Git Bash
 * when it's installed and fall back to PowerShell otherwise. The system
 * prompt tells the model which one it has.
 */
export function detectShell(preferred?: string): ShellInfo {
  if (preferred) {
    const lower = preferred.toLowerCase();
    if (lower.includes('powershell') || lower.includes('pwsh')) return { kind: 'powershell', path: preferred, label: 'PowerShell' };
    if (lower.endsWith('cmd.exe') || lower === 'cmd') return { kind: 'cmd', path: preferred, label: 'cmd.exe' };
    return { kind: 'bash', path: preferred, label: path.basename(preferred) };
  }
  if (process.platform === 'win32') {
    const candidates = [
      'C:\\Program Files\\Git\\bin\\bash.exe',
      'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
      path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Git', 'bin', 'bash.exe'),
    ];
    for (const candidate of candidates) if (existsSync(candidate)) return { kind: 'bash', path: candidate, label: 'Git Bash' };
    return { kind: 'powershell', path: 'powershell.exe', label: 'Windows PowerShell' };
  }
  const envShell = process.env.SHELL;
  if (envShell && /(bash|zsh)$/.test(envShell)) return { kind: 'bash', path: envShell, label: path.basename(envShell) };
  if (existsSync('/bin/bash')) return { kind: 'bash', path: '/bin/bash', label: 'bash' };
  return { kind: 'sh', path: '/bin/sh', label: 'sh' };
}

function shellArgs(shell: ShellInfo, command: string): string[] {
  switch (shell.kind) {
    case 'powershell':
      return [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; ${command}`,
      ];
    case 'cmd':
      return ['/d', '/s', '/c', command];
    default:
      return ['-c', command];
  }
}

/** Environment for agent commands: no pagers, no prompts, no color codes. */
function commandEnv(): NodeJS.ProcessEnv {
  return withSdksOnPath({
    ...process.env,
    PAGER: 'cat',
    GIT_PAGER: 'cat',
    GIT_TERMINAL_PROMPT: '0',
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    npm_config_yes: 'true',
    PYTHONUNBUFFERED: '1',
    // Windows consoles default Python to cp1252, so printing "→" or an emoji crashes the script.
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
  });
}

/**
 * Git Bash keeps every process a command starts in the command's own process group, but not always under it in
 * Windows' process tree: running a script (npm, npx and yarn are scripts there) starts a new Windows process whose
 * parent has already gone. taskkill /T from the shell then stopped the shell alone: `npm run seed` and the in-memory
 * database it started ran on for hours, the command never came back, and Stop could not end it. So under Git Bash on
 * Windows each command first writes its MSYS process id, and a stop ends every process of that group, each with its
 * Windows tree.
 */
interface MsysGroup {
  /** Where the command wrote its shell's MSYS process id. */
  marker: string;
  ps: string;
}
const msysGroups = new WeakMap<ChildProcess, MsysGroup>();
let markers = 0;

/** Git for Windows' own ps, which knows each process's MSYS group and Windows id. */
function gitBashPs(shell: ShellInfo): string | undefined {
  if (process.platform !== 'win32' || shell.kind !== 'bash') return undefined;
  const dir = path.dirname(shell.path);
  return [path.join(dir, 'ps.exe'), path.join(dir, '..', 'usr', 'bin', 'ps.exe')].find((candidate) => existsSync(candidate));
}

/** The Windows ids of the processes in one MSYS group, from Git Bash's ps ("PID PPID PGID WINPID …" per line). */
export function msysGroupWinPids(table: string, group: string): string[] {
  return table
    .split('\n')
    .map((line) => /^\s*[A-Z]?\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(line))
    .filter((m): m is RegExpExecArray => !!m && m[3] === group)
    .map((m) => m[4]!);
}

/** Starts a command in the agent's shell; `env` adds to the agent's environment (diagnose's boot check gives PORT). */
export function spawnShell(shell: ShellInfo, command: string, cwd: string, env?: Record<string, string>): ChildProcess {
  const ps = gitBashPs(shell);
  const marker = ps ? path.join(tmpdir(), `fac-${process.pid}-${++markers}.pid`) : undefined;
  const line = marker ? `echo $$ > "${marker.replace(/\\/g, '/').replace(/["$`]/g, '\\$&')}"; ${command}` : command;
  const child = spawn(shell.path, shellArgs(shell, line), {
    cwd,
    env: env ? { ...commandEnv(), ...env } : commandEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    // Own process group on POSIX so the whole tree can be killed.
    detached: process.platform !== 'win32',
  });
  if (marker && ps) {
    msysGroups.set(child, { marker, ps });
    child.once('close', () => rmSync(marker, { force: true }));
  }
  return child;
}

export function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') {
    const pids = new Set<string>();
    if (child.exitCode === null) pids.add(String(child.pid));
    // The shell may have ended already while what it started runs on.
    const group = msysGroups.get(child);
    if (group && existsSync(group.marker)) {
      const id = readFileSync(group.marker, 'utf8').trim();
      const table = spawnSync(group.ps, [], { encoding: 'utf8', windowsHide: true }).stdout ?? '';
      if (/^\d+$/.test(id)) for (const pid of msysGroupWinPids(table, id)) pids.add(pid);
    }
    for (const pid of pids) spawnSync('taskkill', ['/pid', pid, '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    return;
  }
  if (child.exitCode !== null) return;
  const pid = child.pid;
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
  setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }, 2000).unref();
}

function cleanOutput(raw: string): string {
  return collapseCarriageReturns(stripAnsi(raw)).trim();
}

// ---------------------------------------------------------------- background

interface BackgroundProcess {
  id: string;
  command: string;
  /** The folder it was started from (the project root; the command may cd further). */
  cwd: string;
  child: ChildProcess;
  output: string;
  readUpTo: number;
  exitCode: number | null;
  exited: boolean;
  startedAt: number;
  /** The port it serves on, once it has said. */
  port?: number;
  /** When it last printed anything. */
  lastOutputAt: number;
  /** How many times the agent has read it while it was still running. */
  checks: number;
}

/** Starts of the same app allowed in one task; after that the agent reports instead of guessing again. */
export const MAX_STARTS = 3;

/** Where a cookie jar a command named is on this computer: Git Bash's /tmp and /c/... are Windows folders. */
export function jarLocation(file: string, cwd: string, platform: NodeJS.Platform = process.platform): string {
  if (file.startsWith('~/')) return path.join(homedir(), file.slice(2));
  if (platform === 'win32') {
    const drive = /^\/([a-zA-Z])\/(.*)$/.exec(file);
    if (drive) return path.win32.join(`${drive[1]!.toUpperCase()}:\\`, drive[2]!);
    if (file.startsWith('/tmp/')) return path.join(tmpdir(), file.slice(5));
  }
  return path.resolve(cwd, file);
}

/** Long-running processes (dev servers, watchers) the agent started. */
export class ProcessRegistry {
  private procs = new Map<string, BackgroundProcess>();
  private counter = 0;
  private starts = new Map<string, number>();
  /** Cookie jars this task's commands named (curl -c), removed when it ends: each holds a live session. */
  private jars = new Map<string, string>();

  noteCookieJars(files: string[], cwd: string): void {
    for (const file of files) this.jars.set(jarLocation(file, cwd), file);
  }

  /** Removes the cookie jars named during the task that curl wrote (its header first); their names as the commands gave them. */
  removeCookieJars(): string[] {
    const removed: string[] = [];
    for (const [where, named] of this.jars) {
      try {
        if (existsSync(where) && CURL_JAR_HEADER.test(readFileSync(where, 'utf8').slice(0, 64))) {
          rmSync(where, { force: true });
          removed.push(named);
        }
      } catch {
        // In use, or gone already.
      }
    }
    this.jars.clear();
    return removed;
  }

  /** A new task: start counts begin again. */
  newTask(): void {
    this.starts.clear();
  }

  /** Counts a start of this app in the current task and returns how many there have been. */
  countStart(command: string, cwd = ''): number {
    const key = appId(command, cwd);
    // A start that came up after its start returned (an API that printed "listening" 30 s in) served all the same.
    if (this.list().some((p) => appId(p.command, p.cwd) === key && !p.exited && serverAddress(p.output))) this.starts.delete(key);
    const n = (this.starts.get(key) ?? 0) + 1;
    this.starts.set(key, n);
    return n;
  }

  /**
   * A start that served: the count begins again. Only starts that never worked count toward the limit; a dev server
   * started, used, then stopped for a rebuild was counted as a failure, and the next "run it" was refused.
   */
  startWorked(command: string, cwd = ''): void {
    this.starts.delete(appId(command, cwd));
  }

  /** This app's earlier start that is still running, from this chat. */
  running(command: string, cwd: string): BackgroundProcess | undefined {
    const key = appId(command, cwd);
    return this.list().find((p) => !p.exited && appId(p.command, p.cwd) === key);
  }

  start(shell: ShellInfo, command: string, cwd: string): BackgroundProcess {
    const child = spawnShell(shell, command, cwd);
    const proc: BackgroundProcess = {
      id: `p${++this.counter}`,
      command,
      cwd,
      child,
      output: '',
      readUpTo: 0,
      exitCode: null,
      exited: false,
      startedAt: Date.now(),
      lastOutputAt: Date.now(),
      checks: 0,
    };
    const onData = (buf: Buffer) => {
      proc.lastOutputAt = Date.now();
      proc.output += buf.toString('utf8');
      if (proc.output.length > 400_000) {
        const drop = proc.output.length - 200_000;
        proc.output = proc.output.slice(drop);
        proc.readUpTo = Math.max(0, proc.readUpTo - drop);
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.on('close', (code) => {
      proc.exited = true;
      proc.exitCode = code;
      forgetServer(child.pid);
    });
    child.on('error', (err) => {
      proc.output += `\n[failed to start: ${err.message}]`;
      proc.exited = true;
    });
    this.procs.set(proc.id, proc);
    return proc;
  }

  get(id: string): BackgroundProcess | undefined {
    return this.procs.get(id);
  }

  list(): BackgroundProcess[] {
    return [...this.procs.values()];
  }

  stop(id: string): boolean {
    const proc = this.procs.get(id);
    if (!proc) return false;
    killTree(proc.child);
    forgetServer(proc.child.pid);
    return true;
  }

  killAll(): void {
    for (const proc of this.procs.values()) {
      if (proc.exited) continue;
      killTree(proc.child);
      forgetServer(proc.child.pid);
    }
  }
}

/**
 * Commands that start a server or watcher and never exit by themselves. Run in
 * the foreground they are killed at the time-out just as they come up (a real
 * Flutter build took 96 s, then was stopped at 120 s), so they always run in
 * the background.
 */
const LONG_RUNNING =
  /\bflutter(?:\.bat)?["']?\s+run\b|\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start|serve|preview|watch)\b|(?:^|&&|;|\|\|)\s*(?:npx\s+|bunx\s+|pnpm\s+(?:exec\s+)?)?vite(?:\s+(?:dev|preview|--)|\s*$)|\bnext\s+(?:dev|start)\b|\bng\s+serve\b|\bpython3?\s+-m\s+http\.server\b|\buvicorn\s|\bflask\s+run\b|manage\.py\s+runserver\b|\bphp\s+-S\b|\bdotnet\s+watch\b|\b(?:http-server|live-server|nodemon)\b/i;

export function isLongRunning(command: string): boolean {
  return LONG_RUNNING.test(withoutFolderFlag(command));
}

/** The app a command starts ("flutter run", "npm run", "python http.server"), whatever its ports and flags. */
export function appKey(command: string): string {
  const last = withoutFolderFlag(command.split(/&&|\|\||;/).pop() ?? command);
  const words = last.trim().replace(/^(?:\w+=\S*\s+)*/, '').split(/\s+/).map((w) => w.replace(/^["']|["']$/g, ''));
  const program = (words[0] ?? '').split(/[\\/]/).pop()!.replace(/\.(?:bat|cmd|exe)$/i, '').toLowerCase();
  const sub = words.slice(1).find((w) => w && !w.startsWith('-')) ?? '';
  return `${program} ${sub.toLowerCase()}`.trim();
}

/** The app and the folder it runs in: a project's client and its server are two apps, however each was started. */
export function appId(command: string, cwd: string): string {
  const folder = path.resolve(commandFolder(command, cwd));
  return `${process.platform === 'win32' ? folder.toLowerCase() : folder}\n${appKey(command)}`;
}

/** An app named for the person: its command, and its folder when that is not the project's own. */
function appName(command: string, cwd: string): string {
  const folder = path.relative(cwd || '.', commandFolder(command, cwd)).replace(/\\/g, '/');
  return folder && !folder.startsWith('..') ? `${appKey(command)} in ${folder}` : appKey(command);
}

/** The port a command asks a server to listen on, when it names one. */
export function portIn(command: string): number | undefined {
  const m = /(?:--(?:web-)?port[=\s]+|--server\.port[=\s]+|\s-p\s+|\bPORT=|\bhttp\.server\s+|--listen[=\s]+(?:[\w.]+:)?)(\d{2,5})\b/i.exec(command);
  const port = m ? Number(m[1]) : NaN;
  return port > 0 && port < 65_536 ? port : undefined;
}

function listenable(port: number, host: string): Promise<boolean | undefined> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', (err: NodeJS.ErrnoException) => resolve(err.code === 'EADDRINUSE' || err.code === 'EACCES' ? false : undefined));
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)));
  });
}

/** Whether a connection to the port on this host is answered: something listens there. */
function answers(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (yes: boolean) => {
      socket.destroy();
      resolve(yes);
    };
    socket.setTimeout(600, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * Whether something already listens on the port, on IPv4 or IPv6 (a server bound to localhost may hold only
 * [::1]). A connection is tried too: on Windows, binding 127.0.0.1 succeeds while a server holds every address
 * (Node's default), so a busy port looked free.
 */
export async function portBusy(port: number): Promise<boolean> {
  const bound = await Promise.all(['127.0.0.1', '::1'].map((host) => listenable(port, host)));
  if (bound.some((free) => free === false)) return true;
  // After the bind checks, never beside them: a connection made meanwhile reaches the check's own short-lived server.
  const answered = await Promise.all(['127.0.0.1', '::1'].map((host) => answers(port, host)));
  return answered.some(Boolean);
}

export async function freePort(after: number): Promise<number | undefined> {
  for (let port = after + 1; port <= after + 30 && port < 65_536; port++) {
    if (!(await portBusy(port))) return port;
  }
  return undefined;
}

async function untilFree(port: number, ms = 6_000): Promise<boolean> {
  for (let waited = 0; waited < ms; waited += 250) {
    if (!(await portBusy(port))) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/**
 * Makes room for a dev server on the port it will want. FreeAgentCoder's own earlier server there (from this
 * chat, another chat or another window) is stopped first, so "run it again" stays on 5173 instead of moving to
 * 5174, 5175, 5176 while the old ones keep running. A program it did not start is left alone and named.
 * Returns what was done, for the result, or '' when the port was free.
 */
export async function makeRoom(registry: ProcessRegistry, command: string, cwd: string): Promise<string> {
  if (!isLongRunning(command)) return '';
  // The same app started again (to restart it, or because the last start looked quiet): the earlier one goes first.
  // Left running, it held port 4000, and the new API died with EADDRINUSE while the agent killed it by its PID.
  const again = registry.running(command, cwd);
  if (again) {
    registry.stop(again.id);
    if (again.port) await untilFree(again.port);
    else await new Promise((r) => setTimeout(r, 1500));
    return `Stopped ${again.id} (${again.command}), the earlier start of this app, so this one takes its place.`;
  }
  const same = knownServers().find((r) => appId(r.command, r.cwd) === appId(command, cwd));
  if (same) {
    stopPid(same.pid);
    if (same.port) await untilFree(same.port);
    return `Stopped the earlier run of this app FreeAgentCoder started${same.port ? ` on port ${same.port}` : ''}, so this one takes its place.`;
  }
  const port = expectedPort(command, cwd);
  if (!port || !(await portBusy(port))) return '';
  const mine = registry.list().find((p) => !p.exited && (p.port === port || portIn(p.command) === port));
  if (mine) {
    registry.stop(mine.id);
    await untilFree(port);
    return `Stopped ${mine.id} (${mine.command}), the earlier server on port ${port}, so this one can use it.`;
  }
  const earlier = knownServers().find((r) => r.port === port);
  if (earlier) {
    stopPid(earlier.pid);
    await untilFree(port);
    return `Stopped the dev server FreeAgentCoder started earlier for ${path.basename(earlier.cwd)} on port ${port}, so this one can use it.`;
  }
  const holder = await portOwner(port);
  const who = holder ? ` (process ${holder.pid}${holder.command ? `: ${holder.command.replace(/\s+/g, ' ').slice(0, 140)}` : ''})` : '';
  return `Port ${port} is held by another program${who} that FreeAgentCoder did not start, so it was left running and this server takes the next free port. Tell the user its real address below, and that saying "stop the server on port ${port}" frees ${port}.`;
}

/** Why a background start should not happen, checked before anything runs; undefined when it may. */
export async function startProblem(registry: ProcessRegistry, command: string, cwd = ''): Promise<string | undefined> {
  const port = portIn(command);
  if (port && (await portBusy(port))) {
    const owner = registry.list().find((p) => !p.exited && portIn(p.command) === port);
    if (owner) {
      return `Not started: port ${port} is already used by ${owner.id}, which you started (${owner.command}). Read its output with the process tool (it may already be serving), or stop it with the process tool before starting again.`;
    }
    const free = await freePort(port);
    return `Not started: port ${port} is already in use by another program on this computer. Do not stop a program you did not start; use port ${free ?? port + 1} instead${free ? ' (it is free)' : ''}.`;
  }
  const starts = registry.countStart(command, cwd);
  if (starts > MAX_STARTS) {
    return `Not started: "${appName(command, cwd)}" has been started ${starts - 1} times in this task and never served. Stop here and tell the user plainly: the exact error from the last start, which files you changed and why, and what you would try next. Do not start it again.`;
  }
  return undefined;
}

// ---------------------------------------------------------------- mistakes

const KNOWN_VARS = /^(?:USERPROFILE|LOCALAPPDATA|APPDATA|PROGRAMDATA|PROGRAMFILES|PROGRAMFILES\(X86\)|TEMP|TMP|HOMEDRIVE|HOMEPATH|SYSTEMROOT|WINDIR|PATH|USERNAME|COMPUTERNAME|ONEDRIVE|PUBLIC|ALLUSERSPROFILE)$/i;
const CMD_VAR = /%([A-Za-z_][A-Za-z0-9_()]{2,})%/g;
/** The command hands its text to cmd or PowerShell, where their own variable syntax works. */
const OTHER_SHELL = /\b(?:cmd(?:\.exe)?\s+[/]{1,2}[ck]|powershell(?:\.exe)?|pwsh(?:\.exe)?)\b/i;

/**
 * A variable written for another shell, which this one passes through literally.
 * Git Bash leaves %USERPROFILE% as it is, so `mkdir %USERPROFILE%\sdk` makes a
 * folder named "%USERPROFILE%" in the project (a real chat filled 5.9 GB that
 * way); PowerShell does the same. Refused with the right spelling, before anything runs.
 */
export function shellMistake(shell: ShellInfo, command: string): string | undefined {
  if ((shell.kind === 'bash' || shell.kind === 'sh') && /\b(?:powershell|pwsh)(?:\.exe)?\b/i.test(command)) {
    // Inside double quotes bash expands $env:X, $_ and $(...) before PowerShell sees them ($_ became /usr/bin/bash).
    const quoted = command.replace(/'[^']*'/g, "''");
    const hit = /"[^"]*(?<!\\)\$(?:env:|_(?!\w)|[A-Za-z_]\w*|\(|\{)[^"]*"/.exec(quoted);
    if (hit) {
      return `Not run: ${shell.label} expands $ variables inside double quotes before PowerShell sees them ($env:NAME becomes empty and $_ becomes a path). Put the PowerShell code in single quotes ('…'), or save it as a .ps1 file and run powershell -NoProfile -File file.ps1.`;
    }
  }
  if (OTHER_SHELL.test(command)) return undefined;
  if (shell.kind === 'bash' || shell.kind === 'sh' || shell.kind === 'powershell') {
    for (const [, name] of command.matchAll(CMD_VAR)) {
      const value = Object.entries(process.env).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
      if (!KNOWN_VARS.test(name) && value === undefined) continue;
      const spelling = shell.kind === 'powershell' ? `$env:${name}` : `"$${name}"`;
      return (
        `Not run: ${shell.label} does not expand %${name}%, so it would be used as a literal folder name. ` +
        `Write ${spelling}${value ? ` or the full path (${value})` : ''} instead.`
      );
    }
  }
  if (shell.kind === 'bash' || shell.kind === 'sh') {
    const ps = /\$env:([A-Za-z_][A-Za-z0-9_]*)/.exec(command);
    if (ps) {
      const value = process.env[ps[1]];
      return `Not run: $env:${ps[1]} is PowerShell; in ${shell.label} write "$${ps[1]}"${value ? ` or the full path (${value})` : ''}.`;
    }
  }
  return undefined;
}

/** Windows programs whose switches look like paths to Git Bash (/c, /PID, /F). */
const SWITCH_PROGRAMS = new Set(['cmd', 'taskkill', 'tasklist', 'findstr', 'reg', 'sc', 'net', 'schtasks', 'where', 'ping', 'xcopy', 'robocopy', 'icacls', 'wmic', 'netsh', 'attrib', 'explorer', 'start']);
const SWITCH_ARG = /\s\/[A-Za-z?](?=[\s:"']|$)/;

/**
 * Git Bash rewrites an argument like /c or /PID into a Windows path ("C:/Program Files/Git/PID"), so
 * `cmd.exe /c "..."` printed only the banner and ran nothing, and `taskkill /PID 123 /F` failed. A command
 * that calls such a program with slash switches runs with path conversion off; other commands are unchanged,
 * since /c/Users/... style paths still need the conversion.
 */
export function windowsSwitches(shell: ShellInfo, command: string, platform: string = process.platform): string {
  if (platform !== 'win32' || (shell.kind !== 'bash' && shell.kind !== 'sh')) return command;
  return command
    .split(/(&&|\|\||;|\|)/)
    .map((segment, i) => {
      if (i % 2 === 1) return segment;
      const body = segment.replace(/^\s*(?:\w+=\S*\s+)*/, '');
      if (/MSYS2?_(?:NO_PATHCONV|ARG_CONV_EXCL)/.test(segment)) return segment;
      const program = /^["']?([^\s"']+)/.exec(body)?.[1];
      const name = program?.split(/[\\/]/).pop()?.replace(/\.exe$/i, '').toLowerCase();
      if (program === 'tar' && /\.zip\b/i.test(body)) {
        const lead = segment.slice(0, segment.length - body.length);
        return `${lead}C:/Windows/System32/tar.exe${body.slice(3)}`;
      }
      if (!name || !SWITCH_PROGRAMS.has(name) || !SWITCH_ARG.test(` ${body}`)) return segment;
      const lead = /^\s*/.exec(segment)![0];
      return `${lead}MSYS_NO_PATHCONV=1 ${segment.slice(lead.length)}`;
    })
    .join('');
}

/** `cd` (and cmd's `/d`) before an unquoted `c:\…` or `/c/…` folder, up to the next operator or redirect. */
const CD_TO_FOLDER = /cd[ \t]+(?:\/d[ \t]+)?((?:[A-Za-z]:[\\/]|\/[A-Za-z]\/)[^;&|<>\n"'`$]*?)(?=[ \t]*(?:$|[;&|<>\n])|[ \t]+\d>)/y;

/**
 * Git Bash reads a backslash outside quotes as an escape, so `dir c:\Users\Lenovo\app` asked for "c:UsersLenovoapp" and
 * `npx serve c:\Users\…` for a folder that is not there (21 Nov: several commands in a row failed that way). An unquoted
 * Windows path is given with forward slashes, which Windows and Git Bash both read; quoted text and an escaped space
 * (`My\ App`) are left as they are.
 *
 * `cd` takes one folder, so an unquoted drive path after it runs to the next operator, spaces and all: it is quoted.
 * `cd c:\My Projects\shop && npm test` failed in both shop runs on 15 Dec ("too many arguments").
 */
export function windowsPaths(shell: ShellInfo, command: string, platform: string = process.platform): string {
  if (platform !== 'win32' || (shell.kind !== 'bash' && shell.kind !== 'sh')) return command;
  let out = '';
  let quote = '';
  for (let i = 0; i < command.length; i++) {
    const c = command[i]!;
    if (quote) {
      if (c === quote) quote = '';
      out += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      out += c;
      continue;
    }
    if (c === 'c' && /(?:^|[;&|(\n])[ \t]*$/.test(command.slice(0, i))) {
      CD_TO_FOLDER.lastIndex = i;
      const cd = CD_TO_FOLDER.exec(command);
      if (cd) {
        let folder = cd[1]!.replace(/\\ /g, ' ').replace(/\\/g, '/');
        // `(cd c:\app)`: the closing bracket ends the subshell, it is not part of the name.
        const close = folder.endsWith(')') && folder.split(')').length > folder.split('(').length ? ')' : '';
        if (close) folder = folder.slice(0, -1);
        out += `cd ${/[ ()]/.test(folder) ? `"${folder}"` : folder}${close}`;
        i += cd[0].length - 1;
        continue;
      }
    }
    // A drive path that starts a word: c:\ or C:\, after a space, =, ( or the start.
    if (/[A-Za-z]/.test(c) && command[i + 1] === ':' && command[i + 2] === '\\' && (i === 0 || /[\s=(]/.test(command[i - 1]!))) {
      let j = i;
      let path = '';
      while (j < command.length && !/[\s;&|<>()"']/.test(command[j]!)) {
        if (command[j] === '\\' && command[j + 1] === ' ') {
          path += '\\ ';
          j += 2;
          continue;
        }
        path += command[j] === '\\' ? '/' : command[j];
        j++;
      }
      out += path;
      i = j - 1;
      continue;
    }
    out += c;
  }
  return out;
}

/** The address a dev server printed, so the agent opens and reports the real one instead of guessing. */
const LOCAL_URL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d+)?(?:\/[^\s'"`<>]*)?/i;
/** A dev server's own line for its page: Vite's and Next's "Local:   http://localhost:5173/". */
const PAGE_LINE = new RegExp(String.raw`\bLocal:\s*(${LOCAL_URL.source})`, 'i');

/**
 * Where a server's output says it is served. The page's "Local:" line wins: a full-stack dev script prints the
 * API's address first, and the link given was the API, not the app.
 */
export function serverAddress(output: string): string | undefined {
  const text = stripAnsi(output);
  const found = PAGE_LINE.exec(text)?.[1] ?? LOCAL_URL.exec(text)?.[0];
  if (found) return found.replace(/0\.0\.0\.0/, 'localhost').replace(/[.,;)\]]+$/, '');
  // An API that names only its port ("API listening on port 4000") serves too: read as no address, three good
  // starts counted as failures and the fourth was refused as "never served".
  const port = LISTEN_PORT.exec(text)?.[1];
  return port ? `http://localhost:${port}` : undefined;
}

const LISTEN_PORT = /\b(?:listening|running|started|serving|ready)\b[^\n]{0,40}?(?:\bport\s*:?\s*|\bon\s+:)(\d{2,5})\b/i;

/** The port a server's crash says was taken: Node's EADDRINUSE, Python's "Address already in use". */
function takenPort(output: string): number | undefined {
  const m = /EADDRINUSE[^\n]*?:(\d{2,5})\b|address already in use[^\n]*?:(\d{2,5})\b/i.exec(stripAnsi(output));
  return m ? Number(m[1] ?? m[2]) : undefined;
}

/** Who holds the port a start crashed on, and what to do about it. */
async function whoHolds(registry: ProcessRegistry, port: number): Promise<string> {
  const mine = registry.list().find((p) => !p.exited && p.port === port);
  if (mine) return `Port ${port} is held by ${mine.id} (${mine.command}), which you started earlier: stop it with the process tool, then start this again. Do not kill it by its PID.`;
  const earlier = knownServers().find((r) => r.port === port);
  if (earlier) return `Port ${port} is held by a server FreeAgentCoder started earlier for ${path.basename(earlier.cwd)} (${earlier.command}). Tell the user that saying "stop the server on port ${port}" frees it, or use another port.`;
  const holder = await portOwner(port);
  return `Port ${port} is held by another program${holder ? ` (process ${holder.pid}${holder.command ? `: ${holder.command.replace(/\s+/g, ' ').slice(0, 140)}` : ''})` : ''}. If it is this app's own earlier run, its output above or the process tool says so; otherwise use another port and do not stop a program you did not start.`;
}

/** Whether the output shows the page's own address (not only an API's), for a dev script to wait for. */
export function servesPage(output: string): boolean {
  return PAGE_LINE.test(stripAnsi(output));
}

// ---------------------------------------------------------------- tools

interface RunArgs {
  command: string;
  timeout?: number;
  background?: boolean;
}

export interface ExecResult {
  /** The exit code, or the signal that ended it. */
  exit: number | string | null;
  output: string;
  timedOut: boolean;
  interrupted: boolean;
  /** Why the shell could not start at all. */
  startError?: string;
}

/** Runs a command to the end in the agent's shell and environment, streaming its output to the UI. */
export function execShell(shell: ShellInfo, command: string, cwd: string, timeoutMs: number, ctx: Pick<ToolContext, 'signal' | 'onOutput'>): Promise<ExecResult> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawnShell(shell, command, cwd);
    } catch (err) {
      resolve({ exit: null, output: '', timedOut: false, interrupted: false, startError: (err as Error).message });
      return;
    }
    let output = '';
    const onData = (buf: Buffer) => {
      const text = buf.toString('utf8');
      output += text;
      if (output.length > 2_000_000) output = output.slice(-1_000_000);
      ctx.onOutput?.(text);
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);

    let timedOut = false;
    let interrupted = false;
    // A stopped run comes back within moments, even if something it started still holds its output.
    const giveUp = () => setTimeout(() => settle({ exit: child.exitCode ?? child.signalCode, output: cleanOutput(output), timedOut, interrupted }), KILL_GRACE_MS).unref();
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child);
      giveUp();
    }, timeoutMs);
    const onAbort = () => {
      interrupted = true;
      killTree(child);
      giveUp();
    };
    ctx.signal.addEventListener('abort', onAbort, { once: true });

    let settled = false;
    const settle = (result: ExecResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ctx.signal.removeEventListener('abort', onAbort);
      resolve(result);
    };
    child.on('error', (err) => settle({ exit: null, output, timedOut, interrupted, startError: err.message }));
    child.on('close', (code, sig) => settle({ exit: code ?? sig, output: cleanOutput(output), timedOut, interrupted }));
    // The command has ended and its last output follows within moments. A program it left running can hold the output
    // open for good, and the run would never come back: it ends anyway, and says so.
    child.on('exit', (code, sig) => {
      setTimeout(() => settle({ exit: code ?? sig, output: `${cleanOutput(output)}\n${LEFT_RUNNING}`.trim(), timedOut, interrupted }), EXIT_GRACE_MS).unref();
    });
  });
}

/** How long a run may take to come back after a stop or a time-out. */
const KILL_GRACE_MS = 3_000;
/** How long after a command ends its last output may still arrive. */
const EXIT_GRACE_MS = 2_000;
const LEFT_RUNNING =
  '[The command ended, but something it started is still running and holding its output. A server or watcher belongs in the background (background=true); a script that starts a database or a helper should stop it before it exits.]';

/**
 * A tool that stopped at a question nobody could answer still exits 0: `npm create vite .` in a folder that is not empty
 * prints "Operation cancelled" and does nothing (14 Nov: read as done, the task wrote into a folder with no project
 * and then deleted the folder to start again, five times).
 */
const GAVE_UP = /(?:^|\n)[\s└│◇■×x]*(?:operation\s+cancell?ed|cancell?ed\s+by\s+(?:the\s+)?user|aborted\s+by\s+(?:the\s+)?user|prompt\s+(?:was\s+)?cancell?ed)\b/i;
const CANCELLED_NOTE =
  'Nothing was done: the command stopped at a question it could not ask here (often "the folder is not empty"). Use create_project for a new app, or run it in a new, empty folder inside the project, or give it the flag that answers the question.';

/** Exit 0, but it gave up at a question. */
export function gaveUp(output: string, exit: number | null): boolean {
  return exit === 0 && GAVE_UP.test(output);
}

/** Package installs and restores: slow on a first run, never a reason to stop early. */
const INSTALL =
  /(?:^|[\s;&|(])(?:npm\s+(?:install|i|ci|add)|pnpm\s+(?:install|i|add)|yarn(?:\s+(?:install|add))?(?=\s|$)|bun\s+(?:install|i|add)|pip3?\s+install|uv\s+(?:sync|pip\s+install)|poetry\s+install|dotnet\s+restore|flutter\s+pub\s+get)\b/i;

/**
 * Seconds a command may run when the call does not say. Installs get five minutes: on Windows a fresh `npm install`
 * took two minutes, was stopped as it finished, and the agent could only guess that it had worked.
 */
export function defaultTimeout(command: string): number {
  return INSTALL.test(command) ? 300 : 120;
}

async function runForeground(shell: ShellInfo, command: string, cwd: string, timeoutSec: number, ctx: ToolContext): Promise<ToolResult> {
  const timeoutMs = Math.min(600, Math.max(1, timeoutSec)) * 1000;
  const run = await execShell(shell, command, cwd, timeoutMs, ctx);
  if (run.startError !== undefined) return toolError(`Could not start ${shell.label}: ${run.startError}`);
  const status = run.timedOut
    ? `Timed out after ${timeoutMs / 1000}s and was stopped; anything it wrote may be incomplete. Run servers, watchers and long installs, downloads, extractions or builds with background=true, then check them with the process tool instead of running them again.`
    : run.interrupted
      ? 'Stopped: the user interrupted.'
      : `Exit code: ${run.exit}`;
  const code = typeof run.exit === 'number' ? run.exit : null;
  // A session cookie's value never reaches the chat; the names stay, so a check still shows that one was set.
  const output = hideCookies(run.output);
  const cancelled = gaveUp(output, code);
  return {
    content: `${cancelled ? `${CANCELLED_NOTE}\n` : ''}${status}\n${truncateMiddle(output, 8_000, 0.25) || '(no output)'}`,
    isError: run.timedOut || run.interrupted || code !== 0 || cancelled,
    summary: run.timedOut ? 'timed out' : run.interrupted ? 'interrupted' : `exit ${run.exit}`,
    display: { type: 'command', command, output: output.slice(-4000), exitCode: code, timedOut: run.timedOut },
  };
}

async function runBackground(
  registry: ProcessRegistry,
  shell: ShellInfo,
  command: string,
  cwd: string,
  signal: AbortSignal,
): Promise<ToolResult> {
  const room = await makeRoom(registry, command, cwd).catch(() => '');
  const problem = await startProblem(registry, command, cwd);
  if (problem) return toolError(room ? `${room}\n${problem}` : problem);
  const proc = registry.start(shell, command, cwd);
  const ready = /localhost:\d+|127\.0\.0\.1:\d+|0\.0\.0\.0:\d+|ready in|listening (on|at)|compiled successfully|started server|server running|is being served at|running on http/i;
  // A dev script (the full-stack starter's runs the API and the page together) is ready when the page says where it
  // is: the API's "listening on port 4000" came first, so the start returned with no link for the app.
  const page = /\brun\s+dev\b|\bconcurrently\b|\bvite\b|\bnext\s+dev\b/i.test(command);
  for (let waited = 0; waited < (page ? 20_000 : 8000) && !proc.exited && !signal.aborted; waited += 250) {
    if (page ? servesPage(proc.output) || (waited >= 8000 && ready.test(proc.output)) : ready.test(proc.output)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.readUpTo = proc.output.length;
  const serving = proc.exited ? undefined : serverAddress(proc.output);
  if (serving) {
    registry.startWorked(command, cwd);
    proc.port = portOf(serving);
    if (proc.child.pid !== undefined) rememberServer({ pid: proc.child.pid, cwd, command, port: proc.port, startedAt: proc.startedAt });
  }
  const out = truncateMiddle(cleanOutput(proc.output), 4000, 0.3) || '(no output yet)';
  const taken = takenPort(proc.output);
  const state = taken
    ? await whoHolds(registry, taken)
    : proc.exited
      ? `It already exited with code ${proc.exitCode}.`
      : 'It is still running. Use the process tool to read more output or stop it.';
  const address = serverAddress(proc.output);
  return {
    content: `${room ? `${room}\n` : ''}Started background process ${proc.id}: ${command}\n${state}${address ? `\nIt is serving at ${address}` : ''}\nOutput so far:\n${out}`,
    isError: proc.exited && proc.exitCode !== 0,
    summary: proc.exited ? `exited ${proc.exitCode}` : `running as ${proc.id}`,
    display: { type: 'command', command, output: out, exitCode: proc.exited ? proc.exitCode : null, background: true },
  };
}

export function runCommandTool(shell: ShellInfo, registry: ProcessRegistry): Tool<RunArgs> {
  return {
    name: 'run_command',
    description: `Run a shell command (${shell.label}) in the project folder and get its output and exit code: install packages, build, run tests, use git, etc. There is no terminal or keyboard input, so pass non-interactive flags. Default timeout 120s, 300s for package installs (max 600). Start dev servers and other long-running processes with background=true.`,
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The command to run' },
        timeout: { type: 'integer', description: 'Seconds before the command is stopped. Default 120 (300 for package installs), max 600' },
        background: { type: 'boolean', description: 'Keep it running in the background (servers, watchers). Default false' },
      },
      required: ['command'],
    },
    // A plain delete of named files in the project goes to the trash and Undo brings it back: a file change, asked
    // about like one (only in "ask" mode), not a risky command.
    kind: (a) => (plainDelete(a.command) ? 'write' : 'exec'),
    label: (a) => `$ ${a.command}${a.background ? '  (background)' : ''}`,
    command: (a) => (plainDelete(a.command) ? undefined : a.command),
    paths: (a, workspace) => (plainDelete(a.command) ?? []).map((target) => workspace.resolve(target)),
    async prepare(args, ctx) {
      const cwd = ctx.workspace.root;
      const refused = ctx.guardCommand?.(args.command);
      if (refused) return toolError(refused);
      const deleting = plainDelete(args.command);
      if (deleting) {
        return {
          preview: { type: 'command', command: args.command, output: '', exitCode: null },
          run: () => deleteUndoably(args.command, deleting, ctx),
        };
      }
      const mistake =
        cookieReadMistake(args.command) ??
        shellMistake(shell, args.command) ??
        sdkGuard(args.command) ??
        nestedProjectMistake(args.command, cwd) ??
        scaffoldMistake(args.command, ctx.offered) ??
        zipCommandMistake(args.command, ctx.offered) ??
        gitMistake(args.command, cwd, ctx.request) ??
        killAllMistake(args.command) ??
        loginMistake(args.command) ??
        toolchainMistake(args.command, cwd) ??
        prismaSqliteMistake(args.command, cwd);
      if (mistake) return toolError(mistake);
      registry.noteCookieJars(cookieJarsIn(args.command), cwd);
      // A type check that would check nothing runs as the one that does (Vite's tsconfig.json: see typecheckThatChecks).
      const typecheck = typecheckThatChecks(args.command, cwd);
      const command = windowsSwitches(shell, windowsPaths(shell, typecheck?.command ?? args.command));
      const background = args.background || isLongRunning(args.command) || extractsBigArchive(args.command, cwd);
      return {
        preview: { type: 'command', command: typecheck?.command ?? args.command, output: '', exitCode: null, background },
        run: async () => {
          const result = background
            ? await runBackground(registry, shell, command, cwd, ctx.signal)
            : await runForeground(shell, command, cwd, args.timeout ?? defaultTimeout(args.command), ctx);
          return typecheck ? { ...result, content: `${result.content}\n\n${typecheck.note}` } : result;
        },
      };
    },
  };
}

/** Runs a plain delete by moving each target to the trash, recorded so Undo puts it back. */
async function deleteUndoably(command: string, targets: string[], ctx: ToolContext): Promise<ToolResult> {
  const deleted: string[] = [];
  const missing: string[] = [];
  for (const target of targets) {
    const abs = ctx.workspace.resolve(target);
    try {
      const moved = await moveToTrash(abs, ctx.workspace.root);
      if (!moved) {
        missing.push(target);
        continue;
      }
      ctx.checkpoints.recordRemoval?.(abs, moved.restore);
      deleted.push(ctx.workspace.relative(abs));
    } catch (error) {
      const why = (error as NodeJS.ErrnoException).code === 'EBUSY' || (error as NodeJS.ErrnoException).code === 'EPERM' ? 'it is in use (a running server or an open file holds it)' : String((error as Error).message ?? error);
      return toolError(`Could not delete ${target}: ${why}.${deleted.length ? ` Deleted before it: ${deleted.join(', ')}.` : ''}`);
    }
  }
  const lines = [deleted.length ? `Deleted ${deleted.join(', ')}. Undo changes brings ${deleted.length === 1 ? 'it' : 'them'} back.` : '', missing.length ? `Not there, so nothing to delete: ${missing.join(', ')}.` : ''].filter(Boolean);
  const output = lines.join('\n');
  return {
    content: `Exit code: 0\n${output}`,
    summary: deleted.length ? `deleted ${deleted.length}` : 'nothing to delete',
    display: { type: 'command', command, output, exitCode: 0 },
    deleted,
  };
}

interface ProcessArgs {
  action: 'list' | 'output' | 'stop';
  id?: string;
  wait_seconds?: number;
}

/**
 * How long reading a job that is not a server waits for it to finish. It used to answer after 20 s of quiet (4 Dec: a
 * 50 GB zip was "checked" about 90 times in 30 minutes, each check resending the whole conversation, 1M+ tokens, and
 * the model ended by stopping the job and calling the half-written file done). Waiting for the exit here costs nothing.
 */
const JOB_WAIT_S = 120;
const JOB_WAIT_MAX_S = 600;

function minutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 1 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${m} min`;
}

export function processTool(registry: ProcessRegistry): Tool<ProcessArgs> {
  return {
    name: 'process',
    description:
      'Manage background processes started with run_command background=true: "list" them, read new "output" from one, or "stop" one. Reading a job that is not a server waits until it finishes (up to wait_seconds), so check a long job once and wait; never stop a job just because it is slow.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'output', 'stop'] },
        id: { type: 'string', description: 'Process id such as "p1" (for output and stop)' },
        wait_seconds: { type: 'number', description: `For "output" on a job that is not a server: how long to wait for it to finish before answering (default ${JOB_WAIT_S}, up to ${JOB_WAIT_MAX_S}).` },
      },
      required: ['action'],
    },
    kind: 'meta',
    // What the process is, not its id (21 Nov: "Check p2 · running" three times meant nothing to the person).
    label: (a) => {
      if (a.action === 'list') return 'List background processes';
      const proc = a.id ? registry.get(a.id) : undefined;
      const what = proc ? (/\b(?:dev|start|serve|preview|vite|next|nodemon|tsx\s+watch)\b/.test(proc.command) ? 'the dev server' : `\`${proc.command.replace(/^cd\s+\S+\s*&&\s*/, '').slice(0, 40)}\``) : (a.id ?? '');
      return `${a.action === 'stop' ? 'Stop' : 'Check'} ${what}`.trim();
    },
    async prepare(args, ctx) {
      return {
        run: async () => {
          if (args.action === 'list') {
            const procs = registry.list();
            if (!procs.length) return { content: 'No background processes.' };
            return {
              content: procs
                .map((p) => `${p.id}  ${p.exited ? `exited (${p.exitCode})` : 'running'}  ${Math.round((Date.now() - p.startedAt) / 1000)}s  ${p.command}`)
                .join('\n'),
            };
          }
          const proc = args.id ? registry.get(args.id) : undefined;
          if (!proc) return toolError(`No background process "${args.id ?? ''}". Use action "list" to see them.`);
          if (args.action === 'stop') {
            registry.stop(proc.id);
            return { content: `Stopped ${proc.id} (${proc.command}).`, summary: 'stopped' };
          }
          // An install, a build or a zip: wait for it to finish here. Every early answer cost a whole step (the
          // conversation resent), and a model that sees "still running" again and again starts guessing.
          if (!proc.exited && !serverAddress(proc.output)) {
            const waitMs = Math.min(JOB_WAIT_MAX_S, Math.max(5, args.wait_seconds ?? JOB_WAIT_S)) * 1000;
            const until = Date.now() + waitMs;
            while (Date.now() < until && !proc.exited && !serverAddress(proc.output) && !ctx.signal.aborted) {
              await new Promise((r) => setTimeout(r, 250));
            }
          }
          const fresh = proc.output.slice(proc.readUpTo);
          proc.readUpTo = proc.output.length;
          const state = proc.exited ? `exited with code ${proc.exitCode}` : 'running';
          const address = proc.exited ? undefined : serverAddress(proc.output);
          if (address) {
            registry.startWorked(proc.command, proc.cwd);
            proc.port ??= portOf(address);
          }
          let note = '';
          if (!proc.exited && !address) {
            proc.checks++;
            const quiet = Date.now() - proc.lastOutputAt;
            note = `\nIt has run ${minutes(Date.now() - proc.startedAt)}${quiet > 60_000 ? `, quiet for the last ${minutes(quiet)}` : ''}.`;
            // Big jobs are slow, not stuck: say so before the model stops one and calls a half-written file done.
            if (proc.checks >= 2) {
              note += ` A long job that is still running is working, not stuck: wait again with wait_seconds ${JOB_WAIT_MAX_S}, or carry on with other work and read it later. Do not stop it, and never treat its output file as finished until it has exited with code 0.`;
            }
          }
          return {
            content: `${proc.id} is ${state}.${address ? ` It is serving at ${address}.` : ''}\n${fresh ? `New output:\n${truncateMiddle(cleanOutput(fresh), 8000, 0.2)}` : 'No new output since the last check.'}${note}`,
            summary: state,
          };
        },
      };
    },
  };
}
