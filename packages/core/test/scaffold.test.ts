import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { checksFor, createProjectTool, folderProblem, nextSteps, packageName, STAGING, stepsFor } from '../src/node/scaffold';
import { detectShell } from '../src/node/shell';

let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'fac-scaffold-'));
  await mkdir(path.join(root, 'taken', 'src'), { recursive: true });
  await writeFile(path.join(root, 'taken', 'package.json'), '{}');
  await mkdir(path.join(root, 'editor-only', '.vscode'), { recursive: true });
  await writeFile(path.join(root, 'editor-only', 'README.md'), '# notes');
});

afterAll(() => rm(root, { recursive: true, force: true }));

const tool = createProjectTool(detectShell());
const ctx = () => ({ workspace: new LocalWorkspace(root), signal: new AbortController().signal, files: {}, checkpoints: { record() {} }, todos: { get: () => [], set() {} } }) as never;
const refusal = async (args: Record<string, unknown>) => {
  const prepared = await tool.prepare!(tool.normalize!(args) as never, ctx());
  return 'content' in prepared ? prepared.content : undefined;
};

describe('create_project', () => {
  it('names packages the way npm accepts', () => {
    expect(packageName('Gym Tracker')).toBe('gym-tracker');
    expect(packageName('  Café & Bar!! ')).toBe('cafe-bar');
    expect(packageName('***')).toBe('my-app');
  });

  it('takes a missing folder or one with only editor files, never one with a project in it', async () => {
    expect(await folderProblem(path.join(root, 'new-one'), 'new-one')).toBeUndefined();
    expect(await folderProblem(path.join(root, 'editor-only'), 'editor-only')).toBeUndefined();
    expect(await folderProblem(path.join(root, 'taken'), 'taken')).toBe('taken already has files (package.json, src). Work in that project, or pick a new folder name.');
  });

  it('refuses before running anything: a used folder, a name npm rejects, a folder outside, an unknown kind', async () => {
    expect(await refusal({ kind: 'react', folder: 'taken' })).toMatch(/^taken already has files/);
    expect(await refusal({ kind: 'react', folder: 'My Site' })).toBe('Use a folder name in lowercase letters, numbers and hyphens (npm requires it), e.g. "my-site".');
    expect(await refusal({ kind: 'react', folder: '../elsewhere' })).toBe('../elsewhere is outside the project folder.');
    expect(await refusal({ kind: 'django', folder: 'x' })).toBe('kind must be one of react, fullstack, next.');
    // Ways models name the kinds.
    expect(await refusal({ kind: 'MERN', folder: 'taken' })).toMatch(/^taken already has files/);
  });

  it('never runs a scaffolder that waits for answers, or a "--" a shell could swallow', () => {
    for (const kind of ['react', 'fullstack', 'next'] as const) {
      const { create, install } = stepsFor(kind, '/w/app', '/w', 'app');
      for (const step of [...create, ...install]) expect(step.command).not.toMatch(/\s--\s/);
      expect(create[0]!.command).toMatch(/--no-interactive|--yes$|--yes --skip-install$/);
    }
  });

  it('installs the server only after its package.json is written, so npm never walks up into another project', () => {
    const { create, install } = stepsFor('fullstack', '/w/gym', '/w', 'gym');
    expect(create.map((s) => [s.command.split(' ').slice(0, 3).join(' '), s.cwd])).toEqual([['npx --yes create-vite@latest', '/w/gym']]);
    expect(install.map((s) => s.cwd.replace(/\\/g, '/'))).toEqual(['/w/gym/client', '/w/gym/client', '/w/gym/client', '/w/gym/server', '/w/gym/server', '/w/gym']);
    expect(install.at(-1)!.command).toBe('npm install -D concurrently');
  });

  it('makes a project for the workspace itself in a folder beside the user’s files, to move up after', () => {
    const { create } = stepsFor('react', '/w', '/w', STAGING);
    expect(create[0]).toEqual({ label: 'Create the Vite + React + TypeScript app', command: `npx --yes create-vite@latest ${STAGING} --template react-ts --no-interactive --no-immediate`, cwd: '/w' });
    expect(stepsFor('next', '/w', '/w', STAGING).create[0]!.command).toContain(`create-next-app@latest ${STAGING} `);
  });

  it('proves the setup builds, and tells the model where everything is and what to do next', () => {
    expect(checksFor('fullstack', '/w/gym').map((s) => s.command)).toEqual(['npm run typecheck', 'npm run build']);
    expect(nextSteps('react', 'site')).toContain('there is no tailwind.config.js');
    expect(nextSteps('fullstack', 'gym')).toContain('wait for "API listening" with the process tool');
    expect(nextSteps('next', '.')).toContain('src/app/');
  });
});
