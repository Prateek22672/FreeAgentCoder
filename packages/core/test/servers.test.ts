import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectedPort, knownServers, rememberServer } from '../src/node/servers';
import { makeRoom, portBusy, ProcessRegistry } from '../src/node/shell';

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
});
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
