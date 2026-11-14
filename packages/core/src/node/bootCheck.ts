import type { ChildProcess } from 'node:child_process';
import type { ToolContext } from '../tools/types';
import { stripAnsi } from '../util/text';
import type { Workspace } from '../workspace/types';
import type { Problem } from './diagnose';
import { freePort, killTree, serverAddress, spawnShell, type ShellInfo } from './shell';

/**
 * diagnose's boot check: the server started once, the way a person starts it, on a port of its own. A full-stack run
 * passed its type check and both builds, said "open http://localhost:5173 and sign up", and its server stopped at its
 * first start: the seed made notes with userId where the model required owner. Types cannot see that (Mongoose takes
 * plain objects); only starting it can. Here the server starts with a fresh database (the starter's DEV_DB=memory), so
 * the seed always runs on an empty one, as on a person's first start; it must answer GET /api/health; then the host's
 * API check signs a test user up, lists each route, and signs out. A crash comes back with the line that threw.
 */

export interface ApiContractResult {
  lines: string[];
  failed: number;
}

/** The host's API check (check_api in the extension): signs a test user up and in, reads each list route, signs out. */
export type ApiContract = (base: string, lists: string[], signal: AbortSignal) => Promise<ApiContractResult>;

export interface ServerPart {
  dir: string;
  name: string;
  scripts: Record<string, string>;
  deps: string[];
}

export interface BootOutcome {
  lines: string[];
  problems: Problem[];
}

const SERVER_DEPS = ['express', 'fastify', 'hono', 'koa', '@nestjs/core', '@hono/node-server'];

export const isServerPart = (part: ServerPart): boolean => part.deps.some((d) => SERVER_DEPS.includes(d)) && !!bootCommand(part.scripts);

/** How to start the server once, without a watcher: the dev script's entry under tsx or node, else npm start. */
export function bootCommand(scripts: Record<string, string>, shell: ShellInfo['kind'] = 'bash'): string | undefined {
  const dev = scripts.dev ?? '';
  const envFile = /--env-file(?:=|\s+)(\S+)/.exec(dev)?.[1];
  const flag = envFile ? `--env-file=${envFile} ` : '';
  const ts = /\b(?:tsx\s+watch|ts-node-dev|nodemon)\b[^&|;]*?\s(\S+\.[cm]?ts)\b/.exec(dev)?.[1];
  if (ts) return `npx tsx ${flag}${ts}`;
  const js = /\b(?:node\s+--watch|nodemon)\b[^&|;]*?\s(\S+\.[cm]?js)\b/.exec(dev)?.[1];
  if (js) return `node ${flag}${js}`;
  if (!scripts.start) return undefined;
  if (!scripts.build || !/\bdist\b|\bbuild\b/.test(scripts.start)) return 'npm start';
  // Windows PowerShell 5.1 has no &&.
  return shell === 'powershell' ? 'npm run build; if ($?) { npm start }' : 'npm run build && npm start';
}

/** The /api routes the app mounts (app.use('/api/notes', …)), less sign-in and health: each is a list to read. */
export async function mountedLists(ws: Workspace, dir: string): Promise<string[]> {
  const out = new Set<string>();
  for (const file of ['src/app.ts', 'src/index.ts', 'src/server.ts', 'src/app.js', 'src/index.js', 'src/server.js']) {
    // Comments out: the starter's own says "mounted here: app.use('/api/tasks', tasks)" as an example.
    const text = (await ws.readFile(ws.resolve(ws.join(dir, file))).catch(() => undefined))?.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
    for (const m of text?.matchAll(/\.use\(\s*['"`](\/api\/[\w-]+)['"`]\s*,/g) ?? []) {
      if (!/^\/api\/(?:auth|health|users?|me|session|login|logout|signup|register)\b/.test(m[1]!)) out.add(m[1]!);
    }
  }
  return [...out].slice(0, 8);
}

/**
 * Whether the server can start on a database nothing keeps: the starter's db.ts takes DEV_DB=memory, and an empty
 * MONGODB_URI makes it use that one even when server/.env names a hosted database. Only then does the check sign a
 * test user up: test accounts never land in a person's own data.
 */
async function throwaway(ws: Workspace, dir: string): Promise<boolean> {
  const db = await ws.readFile(ws.resolve(ws.join(dir, 'src/db.ts'))).catch(() => '');
  return db.includes("process.env.DEV_DB === 'memory'");
}

/** What a crash says, and the line of the app's own code it came from. */
export function crashOf(output: string, dir: string): { message: string; file?: string; line?: number } {
  const text = stripAnsi(output).replace(/\r/g, '');
  const message =
    /^\s*(?:Seed failed[^\n]*?:\s*)?((?:[A-Z]\w*)?Error(?:\s*\[[\w-]+\])?:\s*[^\n]+)/m.exec(text)?.[1] ??
    /^\s*(Invalid environment:[^\n]+)/m.exec(text)?.[1] ??
    text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-5)
      .join(' ');
  const home = dir.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  for (const at of text.split('\n').filter((l) => /^\s*at\s/.test(l))) {
    // "at fn (C:\My Projects\shop\src\seed.ts:10:5)", or bare: "at file:///C:/shop/dist/index.js:9:1".
    const m = /\(([^()\n]+?):(\d+):\d+\)\s*$/.exec(at) ?? /^\s*at\s+(?:async\s+)?((?:file:\/\/\/?)?(?:[A-Za-z]:[\\/]|\/)[^()\n]+?):(\d+):\d+\s*$/.exec(at);
    if (!m) continue;
    let file = m[1]!.replace(/^file:\/\/\/?/, '');
    try {
      file = decodeURIComponent(file);
    } catch {
      // not URL-encoded
    }
    file = file.replace(/\\/g, '/');
    if (!/^[A-Za-z]:\/|^\//.test(file) || !/\.[cm]?[jt]sx?$/.test(file)) continue;
    if (!file.toLowerCase().startsWith(`${home}/`) || /\/node_modules\//.test(file)) continue;
    const rel = file.slice(home.length + 1);
    // Built output has no source map here: name the source file, without a line that would be the built one's.
    if (/^dist\//.test(rel)) return { message: message.slice(0, 400), file: rel.replace(/^dist\//, 'src/').replace(/\.js$/, '.ts') };
    return { message: message.slice(0, 400), file: rel, line: Number(m[2]) };
  }
  return { message: message.slice(0, 400) };
}

/** What usually fixes what a crash at start says. */
export function startHint(message: string): string | undefined {
  const required = /(\w+) validation failed: [\w.]+: Path `([\w.]+)` is required/i.exec(message);
  if (required)
    return `Records are made without "${required[2]}", which the ${required[1]} model requires: a seed or a route uses another field name (userId, user) than the schema's. Use the schema's names (src/models/), or change the schema.`;
  if (/Cannot find (?:module|package)|ERR_MODULE_NOT_FOUND/.test(message)) return 'A file or package is missing: fix the import path (Node ESM needs ".js" on relative imports), or install the package in this part.';
  if (/EADDRINUSE/.test(message)) return 'The port is taken: the server must listen on process.env.PORT (the config reads it), never a fixed port.';
  if (/MongooseServerSelectionError|ECONNREFUSED[^\n]*27017|MONGODB_URI/.test(message)) return 'The database is not reachable: check MONGODB_URI in server/.env, or leave it unset for the development database.';
  if (/is not a (?:function|constructor)/.test(message)) return 'Something is imported the wrong way: a default export used as a named one (or the reverse), or a model used before it is defined.';
  if (/E11000/.test(message)) return 'The same unique value went in twice: make records only when the collection is empty (seedIfEmpty), with distinct values.';
  if (/Invalid environment|JWT_SECRET/.test(message)) return 'A setting is missing or wrong: src/config.ts names it; give it a development default or add it to server/.env and .env.example.';
  if (/SyntaxError/.test(message)) return 'The code does not parse: fix the line it names.';
  return undefined;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The HTTP status a GET answers with, or undefined while nothing answers. */
async function statusOf(url: string, signal: AbortSignal): Promise<number | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(2_000)]) });
    await response.body?.cancel().catch(() => undefined);
    return response.status;
  } catch {
    return undefined;
  }
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    const done = setTimeout(resolve, 6_000);
    child.once('close', () => {
      clearTimeout(done);
      resolve();
    });
    killTree(child);
  });
}

/** Starts the server once, checks it answers (and its API, when the host can), and stops it. */
export async function bootCheck(
  ws: Workspace,
  shell: ShellInfo,
  part: ServerPart,
  ctx: Pick<ToolContext, 'signal' | 'onOutput'>,
  contract?: ApiContract,
): Promise<BootOutcome> {
  const command = bootCommand(part.scripts, shell.kind)!;
  const port = (await freePort(4100)) ?? 4199;
  const fresh = await throwaway(ws, part.dir);
  const env: Record<string, string> = { PORT: String(port), NODE_ENV: 'development' };
  if (fresh) Object.assign(env, { DEV_DB: 'memory', MONGODB_URI: '' });
  const startedAt = Date.now();
  const child = spawnShell(shell, command, part.dir, env);
  let output = '';
  const ended: { code?: number } = {};
  const onData = (buf: Buffer) => {
    const text = buf.toString('utf8');
    output += text;
    if (output.length > 200_000) output = output.slice(-100_000);
    ctx.onOutput?.(text);
  };
  child.stdout?.on('data', onData);
  child.stderr?.on('data', onData);
  child.on('close', (code) => (ended.code = code ?? -1));
  child.on('error', (err) => {
    output += `\n${err.message}`;
    ended.code = -1;
  });

  const where = `${part.name}: \`${command}\` on port ${port}${fresh ? ' with a fresh development database' : ''}`;
  const problem = (message: string, file?: string, line?: number): Problem => ({ part: part.name, stage: 'start', file, line, message });
  try {
    let status: number | undefined;
    let elsewhere: string | undefined;
    for (;;) {
      if (ctx.signal.aborted) return { lines: [], problems: [problem('The check was stopped before the server answered.')] };
      if (ended.code !== undefined) break;
      // The first start on a computer downloads MongoDB (about 800 MB on Windows): waiting is the only way through.
      // mongodb-memory-server's progress line ('Downloading MongoDB "8.2.1": 12.3% (…)'), not the starter's note.
      const downloading = /Downloading MongoDB/.test(output) && !/listening|ready|started/i.test(output);
      if (Date.now() - startedAt > (downloading ? 8 * 60_000 : 60_000)) break;
      status = await statusOf(`http://127.0.0.1:${port}/api/health`, ctx.signal);
      if (status !== undefined) break;
      // An app that ignores PORT says where it went instead: once that answers, there is no need to wait on.
      const said = serverAddress(output);
      if (said && !said.endsWith(`:${port}`) && (await statusOf(`${said.replace(/\/+$/, '')}/api/health`, ctx.signal)) !== undefined) {
        elsewhere = said;
        break;
      }
      await sleep(500);
    }
    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    if (status === undefined) {
      const crash = crashOf(output, part.dir);
      if (ended.code !== undefined) {
        const head = `The server stopped at its start (exit ${ended.code}) before it answered: ${crash.message}`;
        return { lines: [`START ${where}: stopped after ${seconds} s.`], problems: [problem(head, crash.file, crash.line)] };
      }
      const why = elsewhere
        ? `It ignores PORT: it said ${elsewhere}. Listen on process.env.PORT (the config reads it), so a host and this check can give it a port.`
        : /Downloading MongoDB/.test(output)
          ? 'It was still downloading the development MongoDB after 8 minutes: let it finish (start the server in the background and wait for "API listening"), then diagnose again.'
          : `It did not answer GET /api/health within ${seconds} s. Its last words: ${crash.message}`;
      return { lines: [`START ${where}: no answer.`], problems: [problem(why)] };
    }
    // Errors printed while it came up, such as a seed the app now survives.
    await sleep(1_200);
    // Said plainly, as a run checked the API on this port after diagnose had closed it (release check 11).
    const lines = [`START ${where}: GET /api/health → ${status} after ${seconds} s. (Port ${port} was diagnose's own and is closed when it finishes: to use the app, start it yourself and use its own port.)`];
    const problems: Problem[] = [];
    if (status === 404) problems.push(problem('The server runs but has no GET /api/health: add one that answers { ok: true }, for hosts and checks to know it is up.'));
    const seed = /^[^\n]*(?:Seed failed|Unhandled(?:PromiseRejection| rejection)|uncaught exception)[^\n]*$/im.exec(stripAnsi(output));
    if (seed) {
      const crash = crashOf(output.slice(seed.index), part.dir);
      problems.push(problem(`The server runs, but printed an error as it started: ${crash.message}`, crash.file, crash.line));
    }
    if (ended.code !== undefined) problems.push(problem(`The server stopped right after answering (exit ${ended.code}): ${crashOf(output, part.dir).message}`));
    if (!problems.length && contract) {
      if (fresh) {
        const lists = await mountedLists(ws, part.dir);
        const api = await contract(`http://127.0.0.1:${port}`, lists, ctx.signal);
        lines.push(...api.lines.map((l) => `   ${l}`));
        for (const l of api.lines.filter((l) => l.startsWith('✕'))) problems.push(problem(`API: ${l.slice(2)}`));
      } else {
        lines.push('   Sign-up was not tried: this server keeps its data (no DEV_DB=memory database), and a check must not leave test accounts in it. check_api does it when you choose.');
      }
    }
    return { lines, problems };
  } finally {
    await stop(child);
  }
}
