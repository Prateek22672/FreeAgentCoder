import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandFolder, expectedPort, knownServers, rememberServer } from '../src/node/servers';
import { appId, appKey, detectShell, isLongRunning, makeRoom, MAX_STARTS, portBusy, ProcessRegistry, startProblem } from '../src/node/shell';

const listen = (port: number) =>
  new Promise<ChildProcess>((resolve) => {
    const child = spawn(process.execPath, ['-e', `require('http').createServer((q,s)=>s.end('x')).listen(${port},()=>console.log('up'))`], { stdio: 'pipe' });
    child.stdout!.once('data', () => resolve(child));
  });

let project: string;
beforeAll(() => {
  process.env.FREEAGENTCODER_SERVERS_DIR = mkdtempSync(path.join(tmpdir(), 'fac-servers-'));
  project = mkdtempSync(path.join(tmpdir(), 'fac-app-'));
  writeFileSync(path.join(project, 'package.json'), JSON.stringify({ scripts: { dev: 'vite', preview: 'vite preview', start: 'next start -p 3100' } }));
  mkdirSync(path.join(project, 'site'));
  writeFileSync(path.join(project, 'site', 'package.json'), JSON.stringify({ scripts: { dev: 'vite --port 5200' } }));
  mkdirSync(path.join(project, 'my app'));
  writeFileSync(path.join(project, 'my app', 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
  mkdirSync(path.join(project, 'api'));
  writeFileSync(path.join(project, 'api', 'package.json'), JSON.stringify({ scripts: { dev: 'node server.js' } }));
  writeFileSync(path.join(project, 'api', 'server.js'), "require('http').createServer((q, s) => s.end('ok')).listen(5797, () => console.log('API listening on port 5797'));");
});

/** A path as Git Bash writes it: /c/Users/... with escaped spaces. */
const bashPath = (dir: string) => dir.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`).replace(/ /g, '\\ ');
afterAll(() => {
  delete process.env.FREEAGENTCODER_SERVERS_DIR;
});

describe('the port a dev server will want', () => {
  it('reads the command, then the package.json script, then the tool’s default', () => {
    expect(expectedPort('npm run dev', project)).toBe(5173);
    expect(expectedPort('npm run preview', project)).toBe(4173);
    expect(expectedPort('npm start', project)).toBe(3100);
    expect(expectedPort('cd site && npm run dev', project)).toBe(5200);
    expect(expectedPort('npx vite --port 4000', project)).toBe(4000);
    expect(expectedPort('npm run build', project)).toBeUndefined();
  });

  it('follows npm --prefix and a cd written the Git Bash way', () => {
    expect(expectedPort('npm --prefix site run dev', project)).toBe(5200);
    expect(expectedPort('cd my\\ app && npm run dev', project)).toBe(5173);
    if (process.platform === 'win32') expect(expectedPort(`cd ${bashPath(path.join(project, 'site'))} && npm run dev`, '/elsewhere')).toBe(5200);
    expect(isLongRunning('npm --prefix packlight/server run dev')).toBe(true);
  });
});

describe('one app, however it is started', () => {
  it('is the same app by folder and program, and a client is not its server', () => {
    const root = project;
    expect(appKey('npm --prefix packlight/server run dev')).toBe('npm run');
    expect(commandFolder('npm --prefix "my app" run dev', root)).toBe(path.join(root, 'my app'));
    expect(appId('npm --prefix site run dev', root)).toBe(appId('cd site && npm run dev', root));
    if (process.platform === 'win32') expect(appId(`cd ${bashPath(path.join(root, 'site'))} && npm run dev`, root)).toBe(appId('npm --prefix site run dev', root));
    expect(appId('npm --prefix client run dev', root)).not.toBe(appId('npm --prefix server run dev', root));
  });

  it('stops its own earlier start before starting it again, however the command is written', async () => {
    const registry = new ProcessRegistry();
    const first = registry.start(detectShell(), 'npm --prefix api run dev', project);
    for (let waited = 0; waited < 20_000 && !/listening/.test(first.output); waited += 200) await new Promise((r) => setTimeout(r, 200));
    expect(first.output).toContain('API listening on port 5797');
    first.port = 5797;
    const note = await makeRoom(registry, 'cd api && npm run dev', project);
    expect(note).toBe(`Stopped ${first.id} (npm --prefix api run dev), the earlier start of this app, so this one takes its place.`);
    expect(await portBusy(5797)).toBe(false);
  }, 40_000);

  it('counts a start that came up late as one that served', async () => {
    const registry = new ProcessRegistry();
    for (let i = 0; i < MAX_STARTS; i++) expect(await startProblem(registry, 'npm --prefix api run dev', project)).toBeUndefined();
    const late = registry.start(detectShell(), 'npm --prefix api run dev', project);
    try {
      for (let waited = 0; waited < 20_000 && !/listening/.test(late.output); waited += 200) await new Promise((r) => setTimeout(r, 200));
      expect(await startProblem(registry, 'cd api && npm run dev', project)).toBeUndefined();
    } finally {
      registry.killAll();
    }
  }, 40_000);
});

describe('making room for a dev server', () => {
  it('stops FreeAgentCoder’s own earlier server on the port, from another chat or window', async () => {
    const old = await listen(5793);
    rememberServer({ pid: old.pid!, cwd: path.join(tmpdir(), 'new2'), command: 'npm run dev', port: 5793, startedAt: Date.now() });
    const note = await makeRoom(new ProcessRegistry(), 'npx vite --port 5793', project);
    expect(note).toBe('Stopped the dev server FreeAgentCoder started earlier for new2 on port 5793, so this one can use it.');
    expect(await portBusy(5793)).toBe(false);
    expect(knownServers().some((r) => r.port === 5793)).toBe(false);
  }, 30_000);

  it('leaves a program it did not start running, and names it', async () => {
    const theirs = await listen(5794);
    try {
      const note = await makeRoom(new ProcessRegistry(), 'npx vite --port 5794', project);
      expect(note).toMatch(new RegExp(`^Port 5794 is held by another program \\(process ${theirs.pid}`));
      expect(note).toContain('saying "stop the server on port 5794" frees 5794');
      expect(await portBusy(5794)).toBe(true);
    } finally {
      theirs.kill();
    }
  }, 30_000);

  it('says nothing when the port is free or the command is no server', async () => {
    expect(await makeRoom(new ProcessRegistry(), 'npx vite --port 5795', project)).toBe('');
    expect(await makeRoom(new ProcessRegistry(), 'npm run build', project)).toBe('');
  });
});
