import { execFile, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

/**
 * The dev servers FreeAgentCoder started, on this computer, in any window and
 * any chat, kept in one small file so they outlive the chat that started them.
 * A user ran a portfolio, came back to it in another chat, and every "run it"
 * landed on a new port (5175, then 5176) because the old servers still held
 * 5173 and 5174, while the link offered was 5173, where another app answered.
 * Now a new server first stops FreeAgentCoder's own earlier server on the port
 * it wants, and says plainly when someone else holds it.
 */

export interface ServerRecord {
  pid: number;
  cwd: string;
  command: string;
  port?: number;
  startedAt: number;
}

const FILE = () => path.join(process.env.FREEAGENTCODER_SERVERS_DIR ?? path.join(tmpdir(), 'freeagentcoder'), 'servers.json');

export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function load(): ServerRecord[] {
  try {
    const data = JSON.parse(readFileSync(FILE(), 'utf8')) as unknown;
    return Array.isArray(data) ? data.filter((r): r is ServerRecord => !!r && typeof (r as ServerRecord).pid === 'number') : [];
  } catch {
    return [];
  }
}

function save(records: ServerRecord[]): void {
  try {
    mkdirSync(path.dirname(FILE()), { recursive: true });
    writeFileSync(FILE(), JSON.stringify(records), 'utf8');
  } catch {
    // Best effort: without the file, a server is simply not recognised later.
  }
}

/** The servers FreeAgentCoder started that are still running. */
export function knownServers(): ServerRecord[] {
  const all = load();
  const live = all.filter((r) => alive(r.pid));
  if (live.length !== all.length) save(live);
  return live;
}

export function rememberServer(record: ServerRecord): void {
  save([...knownServers().filter((r) => r.pid !== record.pid), record]);
}

export function forgetServer(pid: number | undefined): void {
  if (pid === undefined) return;
  const all = load();
  if (all.some((r) => r.pid === pid)) save(all.filter((r) => r.pid !== pid));
}

/** Stops a process and everything it started (a shell, npm, then the server itself). */
export function stopPid(pid: number): void {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } else {
    for (const target of [-pid, pid]) {
      try {
        process.kill(target, 'SIGTERM');
        break;
      } catch {
        // not a group leader, or already gone
      }
    }
  }
  forgetServer(pid);
}

/** The port a URL is served on. */
export function portOf(address: string): number | undefined {
  const m = /:(\d{2,5})(?:\/|$)/.exec(address);
  return m ? Number(m[1]) : undefined;
}

const SCRIPT = /(?:^|&&|;)\s*(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(dev|start|serve|preview)\b/;
const CD_FIRST = /^\s*cd\s+(?:"([^"]+)"|'([^']+)'|((?:\\ |\S)+))\s*(?:&&|;)/;
/** npm's --prefix, pnpm's -C / --dir and yarn's --cwd: the folder a package script runs in. */
const FOLDER_FLAG = /\s(?:--prefix|-C|--dir|--cwd)(?:=|\s+)(?:"([^"]+)"|'([^']+)'|((?:\\ |\S)+))/;
const PORT_FLAG = /(?:--port[=\s]+|\s-p\s+|\bPORT=)(\d{2,5})\b/;

/** A path as a shell wrote it, for Node: "release\ check" unescaped, and Git Bash's /c/Users as C:/Users on Windows. */
function shellPath(written: string): string {
  const plain = written.replace(/\\ /g, ' ');
  return process.platform === 'win32' ? plain.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:') : plain;
}

/**
 * The folder a command's program runs in: after a leading `cd`, then in the folder a package manager is pointed at.
 * `npm --prefix packlight/client run dev` and `cd …/packlight/client && npm run dev` start the same app; neither was
 * seen as such, so the earlier one kept its port and the new one moved to 5174.
 */
export function commandFolder(command: string, cwd: string): string {
  const cd = CD_FIRST.exec(command);
  let dir = cd ? path.resolve(cwd, shellPath(cd[1] ?? cd[2] ?? cd[3] ?? '.')) : cwd;
  const last = command.split(/&&|\|\||;/).pop() ?? command;
  const flag = FOLDER_FLAG.exec(` ${last}`);
  if (flag) dir = path.resolve(dir, shellPath(flag[1] ?? flag[2] ?? flag[3] ?? '.'));
  return dir;
}

/** The command without its folder flag, so `npm --prefix x run dev` reads as `npm run dev`. */
export function withoutFolderFlag(command: string): string {
  return command.replace(new RegExp(FOLDER_FLAG.source, 'g'), '');
}

/**
 * The port a dev-server command will try first: the one it names, else its
 * tool's default (Vite 5173, vite preview 4173, Next and Create React App
 * 3000, Astro 4321, Angular 4200), read from package.json for `npm run dev`.
 */
export function expectedPort(command: string, cwd: string): number | undefined {
  const named = PORT_FLAG.exec(command);
  if (named) return Number(named[1]);
  const dir = commandFolder(command, cwd);
  command = withoutFolderFlag(command);
  let line = command;
  const script = SCRIPT.exec(command);
  if (script) {
    try {
      const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as { scripts?: Record<string, string> };
      line = pkg.scripts?.[script[1]!] ?? line;
    } catch {
      return undefined;
    }
    const inScript = PORT_FLAG.exec(line);
    if (inScript) return Number(inScript[1]);
  }
  if (/\bvite\s+preview\b/.test(line)) return 4173;
  if (/\bvite\b/.test(line)) return 5173;
  if (/\bnext\s+(?:dev|start)\b|\breact-scripts\s+start\b/.test(line)) return 3000;
  if (/\bastro\s+dev\b/.test(line)) return 4321;
  if (/\bng\s+serve\b/.test(line)) return 4200;
  return undefined;
}

/** A program listening on a port on this computer: a dev server, or something else that holds the port. */
export interface Listener {
  port: number;
  pid: number;
  /** Its command line, when the system says. */
  command?: string;
  /** The program's file name: node.exe, python, java. */
  program?: string;
}

/** Runtimes that dev servers run on: what the running-servers list shows, and lets the person stop. */
const DEV_PROGRAM = /^(?:node|nodejs|bun|deno|python\d*(?:\.\d+)?|pythonw?|py|java|dotnet|ruby|php|go|air|uvicorn|gunicorn|flask|rails|cargo)(?:\.exe)?$/i;

const commands = new Map<number, { command?: string; program?: string }>();

/** A command's output, without blocking: the list is read every few seconds while the panel is open. */
function output(file: string, args: string[], timeout: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, encoding: 'utf8', timeout, maxBuffer: 8 * 1024 * 1024 }, (_error, stdout) => resolve(stdout ?? ''));
  });
}

/** The listening TCP ports in the range dev servers use (1024 to 49151), with their processes, one entry per port. */
export async function listeners(): Promise<Listener[]> {
  const found = new Map<number, number>();
  try {
    if (process.platform === 'win32') {
      const out = await output('netstat', ['-ano'], 4000);
      for (const line of out.split(/\r?\n/)) {
        const cols = line.trim().split(/\s+/);
        const port = Number(/:(\d+)$/.exec(cols[1] ?? '')?.[1]);
        const pid = Number(cols[4]);
        if (cols[0] === 'TCP' && cols[3] === 'LISTENING' && port >= 1024 && port < 49_152 && pid > 4 && !found.has(port)) found.set(port, pid);
      }
      // One look-up for the processes not seen before: their command lines barely change.
      const unknown = [...new Set(found.values())].filter((pid) => !commands.has(pid));
      if (unknown.length) {
        const ps = await output(
          'powershell',
          ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "${unknown.map((pid) => `ProcessId=${pid}`).join(' OR ')}" | ForEach-Object { "$($_.ProcessId)\t$($_.Name)\t$($_.CommandLine)" }`],
          8000,
        );
        for (const line of ps.split(/\r?\n/)) {
          const [pid, program, ...rest] = line.split('\t');
          if (pid && /^\d+$/.test(pid)) commands.set(Number(pid), { program, command: rest.join('\t').trim() || undefined });
        }
      }
    } else {
      const out = await output('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpcn'], 4000);
      let pid = 0;
      for (const line of out.split('\n')) {
        if (line.startsWith('p')) pid = Number(line.slice(1));
        else if (line.startsWith('c') && pid && !commands.has(pid)) commands.set(pid, { program: line.slice(1) });
        else if (line.startsWith('n') && pid) {
          const port = Number(/:(\d+)$/.exec(line)?.[1]);
          if (port >= 1024 && port < 49_152 && !found.has(port)) found.set(port, pid);
        }
      }
    }
  } catch {
    return [];
  }
  return [...found].map(([port, pid]) => ({ port, pid, ...commands.get(pid) }));
}

/** The dev servers listening on this computer, by port. */
export async function devServers(): Promise<Listener[]> {
  return (await listeners())
    .filter((l) => DEV_PROGRAM.test(l.program ?? ''))
    .sort((a, b) => a.port - b.port);
}

/** What listens on a port: its process id and, when the system says, its command line. Best effort, a few seconds at most. */
export function portHolder(port: number): { pid: number; command?: string } | undefined {
  try {
    if (process.platform === 'win32') {
      // Every TCP listener, IPv6 too: Vite listens on [::1]:5173 only, which "-p TCP" (IPv4) never shows.
      const out = spawnSync('netstat', ['-ano'], { windowsHide: true, encoding: 'utf8', timeout: 4000 }).stdout ?? '';
      for (const line of out.split(/\r?\n/)) {
        const cols = line.trim().split(/\s+/);
        if (cols[0] === 'TCP' && cols[3] === 'LISTENING' && new RegExp(`:${port}$`).test(cols[1] ?? '')) {
          const pid = Number(cols[4]);
          const ps = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], {
            windowsHide: true,
            encoding: 'utf8',
            timeout: 4000,
          });
          return { pid, command: ps.stdout?.trim() || undefined };
        }
      }
      return undefined;
    }
    const out = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc'], { encoding: 'utf8', timeout: 4000 }).stdout ?? '';
    const pid = Number(/^p(\d+)/m.exec(out)?.[1]);
    return pid ? { pid, command: /^c(.+)$/m.exec(out)?.[1] } : undefined;
  } catch {
    return undefined;
  }
}
