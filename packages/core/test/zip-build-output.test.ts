import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildOutputs, planZip, ZIP_LEAVE_OUT } from '../src/node/zip';

const folders: string[] = [];
afterAll(() => Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))));

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'fac-zip-'));
  folders.push(root);
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

describe('a zip of a project that builds', () => {
  it('leaves its build output out, and keeps a folder that only shares the name', async () => {
    const root = await project({
      'package.json': JSON.stringify({ scripts: { build: 'vite build' } }),
      'src/main.jsx': 'export {};\n',
      'src/dist/keep.js': '// a source folder that happens to be called dist\n',
      'dist/assets/index.js': 'x'.repeat(5000),
      'server/package.json': JSON.stringify({ scripts: { start: 'node index.js' } }),
      'server/dist/keep.txt': 'no build script here, so this stays\n',
      'desk/package.json': JSON.stringify({ scripts: { build: 'electron-builder' } }),
      'desk/build/icon.svg': '<svg/>',
      'cra/package.json': JSON.stringify({ scripts: { build: 'react-scripts build' } }),
      'cra/build/index.html': '<html></html>',
    });
    const outputs = await buildOutputs(root);
    expect(outputs.sort()).toEqual(['/cra/build', '/dist']);
    const plan = await planZip(root, path.join(root, 'out.zip'), [...ZIP_LEAVE_OUT, ...outputs]);
    const rels = plan.files.map((f) => f.rel);
    expect(rels).toContain('src/dist/keep.js');
    expect(rels).toContain('server/dist/keep.txt');
    expect(rels).toContain('desk/build/icon.svg');
    expect(rels).not.toContain('dist/assets/index.js');
    expect(rels).not.toContain('cra/build/index.html');
    expect(plan.leftOut.map((l) => l.name).sort()).toEqual(['build', 'dist']);
  });
});
