import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { bootCheck, bootCommand, crashOf, mountedLists, startHint, type ServerPart } from '../src/node/bootCheck';
import { LocalWorkspace } from '../src/node/local-workspace';
import { detectShell, freePort } from '../src/node/shell';

const shell = detectShell();
const ctx = () => ({ signal: new AbortController().signal });
let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  dir = undefined;
});

/** A server folder with these files, and the part diagnose would find. */
async function server(files: Record<string, string>): Promise<{ ws: LocalWorkspace; part: ServerPart }> {
  dir = await mkdtemp(path.join(tmpdir(), 'boot-'));
  const at = path.join(dir, 'server');
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(at, name)), { recursive: true });
    await writeFile(path.join(at, name), text);
  }
  return { ws: new LocalWorkspace(dir), part: { dir: at, name: 'server', scripts: { dev: 'node --watch src/index.js' }, deps: ['express'] } };
}

// Today's real crash: notes seeded with userId where the model required owner, built output, a path with spaces.
const REAL_CRASH = `No MONGODB_URI set: starting a development MongoDB (the first start downloads it once for this computer, a few minutes)…
Database connected (app).
C:\\Users\\Public\\Documents\\FreeAgentCoder release check\\fullstack\\server\\node_modules\\mongoose\\lib\\document.js:2829
        this.$__.validationError = new ValidationError(this);
                                   ^

ValidationError: Note validation failed: owner: Path \`owner\` is required.
    at model.validate (C:\\Users\\Public\\Documents\\FreeAgentCoder release check\\fullstack\\server\\node_modules\\mongoose\\lib\\document.js:2829:36)
    at async Function._insertMany (C:\\Users\\Public\\Documents\\FreeAgentCoder release check\\fullstack\\server\\node_modules\\mongoose\\lib\\model.js:3151:16)
    at async seedIfEmpty (file:///C:/Users/Public/Documents/FreeAgentCoder%20release%20check/fullstack/server/dist/seed.js:10:5)
    at async file:///C:/Users/Public/Documents/FreeAgentCoder%20release%20check/fullstack/server/dist/index.js:9:1`;

describe('boot check: the server started once, as a person starts it', () => {
  it('starts the dev entry without its watcher', () => {
    expect(bootCommand({ dev: 'tsx watch src/index.ts' })).toBe('npx tsx src/index.ts');
    expect(bootCommand({ dev: 'tsx watch --env-file=.env src/index.ts' })).toBe('npx tsx --env-file=.env src/index.ts');
    expect(bootCommand({ dev: 'nodemon src/server.js' })).toBe('node src/server.js');
    expect(bootCommand({ dev: 'node --watch src/index.js' })).toBe('node src/index.js');
    expect(bootCommand({ start: 'node dist/index.js', build: 'tsc' })).toBe('npm run build && npm start');
    expect(bootCommand({ start: 'node dist/index.js', build: 'tsc' }, 'powershell')).toBe('npm run build; if ($?) { npm start }');
    expect(bootCommand({ start: 'node server.js' })).toBe('npm start');
    expect(bootCommand({ test: 'vitest' })).toBeUndefined();
  });

  it('reads a real crash: the message, and the source file of the built line, past mongoose and a path with spaces', () => {
    const crash = crashOf(REAL_CRASH, 'C:\\Users\\Public\\Documents\\FreeAgentCoder release check\\fullstack\\server');
    expect(crash.message).toBe('ValidationError: Note validation failed: owner: Path `owner` is required.');
    expect(crash.file).toBe('src/seed.ts');
    expect(crash.line).toBeUndefined();
    expect(startHint(crash.message)).toMatch(/without "owner", which the Note model requires: a seed or a route uses another field name \(userId, user\)/);
  });

  it('reads a source line from a frame in a folder with spaces', () => {
    const out = 'TypeError: notes.map is not a function\n    at list (C:\\My Projects\\shop\\server\\src\\routes\\notes.ts:14:22)\n    at Layer.handle (C:\\My Projects\\shop\\server\\node_modules\\express\\lib\\router\\layer.js:95:5)';
    expect(crashOf(out, 'C:\\My Projects\\shop\\server')).toMatchObject({ message: 'TypeError: notes.map is not a function', file: 'src/routes/notes.ts', line: 14 });
  });

  it('finds the lists the app mounts, less sign-in and health', async () => {
    const { ws, part } = await server({
      'src/app.ts':
        "app.use('/api/health', health);\napp.use('/api/auth', auth);\n  // Each resource gets its router in src/routes/, mounted here: app.use('/api/tasks', tasks).\napp.use('/api/notes', notes);\napp.use(\"/api/trips\", trips);\napp.use('/api', notFound);\n",
    });
    expect(await mountedLists(ws, part.dir)).toEqual(['/api/notes', '/api/trips']);
  });

  it('passes a server that answers, on the port it was given, and runs the API check on a throwaway database', async () => {
    const { ws, part } = await server({
      // The starter's marker: this server can start on a database nothing keeps.
      'src/db.ts': "if (process.env.DEV_DB === 'memory') {}\n",
      'src/app.ts': "app.use('/api/notes', notes);\n",
      'src/index.js': `const http = require('node:http');
const port = Number(process.env.PORT);
http.createServer((req, res) => {
  res.writeHead(req.url === '/api/health' ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: true, db: process.env.DEV_DB, uri: process.env.MONGODB_URI }));
}).listen(port, () => console.log('API listening on http://localhost:' + port));
`,
    });
    let seen: { base: string; lists: string[]; env?: unknown } | undefined;
    const outcome = await bootCheck(ws, shell, part, ctx(), async (base, lists) => {
      seen = { base, lists, env: await (await fetch(`${base}/api/health`)).json() };
      return { lines: ['✓ sign up A: POST /api/auth/signup → 201 (cookie session)'], failed: 0 };
    });
    expect(outcome.problems).toEqual([]);
    expect(outcome.lines[0]).toMatch(/^START server: `node src\/index\.js` on port \d+ with a fresh development database: GET \/api\/health → 200 after [\d.]+ s\. \(Port \d+ was diagnose's own and is closed when it finishes: to use the app, start it yourself and use its own port\.\)$/);
    expect(outcome.lines[1]).toBe('   ✓ sign up A: POST /api/auth/signup → 201 (cookie session)');
    expect(seen?.lists).toEqual(['/api/notes']);
    expect(seen?.env).toEqual({ ok: true, db: 'memory', uri: '' });
  }, 30_000);

  it('reports a crash at start with the line that threw, and how such a crash is fixed', async () => {
    const { ws, part } = await server({
      'src/seed.js': `class ValidationError extends Error {}
ValidationError.prototype.name = 'ValidationError';
exports.seed = function seed() {
  throw new ValidationError('Note validation failed: owner: Path \`owner\` is required.');
};
`,
      'src/index.js': "require('./seed.js').seed();\n",
    });
    const outcome = await bootCheck(ws, shell, part, ctx());
    expect(outcome.lines[0]).toMatch(/^START server: .*: stopped after/);
    expect(outcome.problems).toHaveLength(1);
    expect(outcome.problems[0]).toMatchObject({ stage: 'start', file: 'src/seed.js', line: 4 });
    expect(outcome.problems[0]!.message).toMatch(/^The server stopped at its start \(exit 1\) before it answered: ValidationError: Note validation failed: owner/);
  }, 30_000);

  it('says so when the app ignores PORT, as soon as it answers where it went', async () => {
    const fixed = (await freePort(5600))!;
    const { ws, part } = await server({
      'src/index.js': `require('node:http').createServer((req, res) => res.end('{}')).listen(${fixed}, () => console.log('API listening on http://localhost:${fixed}'));\n`,
    });
    const started = Date.now();
    const outcome = await bootCheck(ws, shell, part, ctx());
    expect(Date.now() - started).toBeLessThan(20_000);
    expect(outcome.problems[0]!.message).toBe(`It ignores PORT: it said http://localhost:${fixed}. Listen on process.env.PORT (the config reads it), so a host and this check can give it a port.`);
  }, 30_000);

  it('flags a seed the app survived, and never signs up on a database that keeps its data', async () => {
    const { ws, part } = await server({
      'src/index.js': `console.error('Seed failed (the app runs on without its sample records): ValidationError: Trip validation failed: owner: Path \`owner\` is required.');
require('node:http').createServer((req, res) => res.end('{"ok":true}')).listen(Number(process.env.PORT), () => console.log('API listening'));
`,
    });
    let called = false;
    const outcome = await bootCheck(ws, shell, part, ctx(), async () => {
      called = true;
      return { lines: [], failed: 0 };
    });
    expect(called).toBe(false);
    expect(outcome.problems[0]!.message).toBe('The server runs, but printed an error as it started: ValidationError: Trip validation failed: owner: Path `owner` is required.');
  }, 30_000);

  it('keeps test accounts out of a database that keeps its data', async () => {
    const { ws, part } = await server({
      'src/index.js': "require('node:http').createServer((req, res) => res.end('{\"ok\":true}')).listen(Number(process.env.PORT));\n",
    });
    let called = false;
    const outcome = await bootCheck(ws, shell, part, ctx(), async () => {
      called = true;
      return { lines: [], failed: 0 };
    });
    expect(called).toBe(false);
    expect(outcome.problems).toEqual([]);
    expect(outcome.lines.join('\n')).toMatch(/Sign-up was not tried: this server keeps its data/);
  }, 30_000);
});
