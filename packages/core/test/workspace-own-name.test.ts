import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';

const base = mkdtempSync(path.join(tmpdir(), 'fac-own-'));
const root = path.join(base, 'fullstack-extend');
mkdirSync(path.join(root, 'client', 'src'), { recursive: true });
writeFileSync(path.join(root, 'client', 'src', 'main.tsx'), 'x');
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe("a path that starts with the project's own name (14 Nov: seven failed reads at a task's start)", () => {
  const ws = new LocalWorkspace(root);
  it('is read inside the project', () => {
    expect(ws.resolve('fullstack-extend/client/src/main.tsx')).toBe(path.join(root, 'client', 'src', 'main.tsx'));
    expect(ws.resolve('fullstack-extend/client')).toBe(path.join(root, 'client'));
    expect(ws.resolve('fullstack-extend')).toBe(root);
  });
  it('writes a new file inside the project too (21 Nov: a second fullstack/ was made inside fullstack)', () => {
    expect(ws.resolve('fullstack-extend/client/src/pages/HabitTracker.tsx')).toBe(path.join(root, 'client', 'src', 'pages', 'HabitTracker.tsx'));
    expect(ws.resolve('fullstack-extend/NOTES.md')).toBe(path.join(root, 'NOTES.md'));
    // A folder that is not in the project stays where it was asked for.
    expect(ws.resolve('fullstack-extend/docs/plan.md')).toBe(path.join(root, 'fullstack-extend', 'docs', 'plan.md'));
  });
  it('leaves a real folder of that name alone, and paths that are not there', () => {
    mkdirSync(path.join(root, 'fullstack-extend'));
    expect(ws.resolve('fullstack-extend')).toBe(path.join(root, 'fullstack-extend'));
    expect(ws.resolve('client/nothing.ts')).toBe(path.join(root, 'client', 'nothing.ts'));
  });
});
