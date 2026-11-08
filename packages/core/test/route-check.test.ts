import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { routeCheck } from '../src/node/routeCheck';
import { writeFiles } from '../src/node/scaffold';

let root: string;

async function filesOf(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await filesOf(full)));
    else out.push(full);
  }
  return out;
}

const check = async (app: string) => routeCheck(new LocalWorkspace(app), { dir: path.join(app, 'server'), name: 'server' }, await filesOf(path.join(app, 'server')));

// The order a real run wrote: the summary below the record lookup.
const BUDGET = (summaryFirst: boolean) => {
  const summary = "budget.get('/summary', async (req, res) => { res.json({ data: null }); });";
  const byId = "budget.get('/:id', async (req, res) => { res.json({ data: null }); });";
  return [
    "import { Router } from 'express';",
    'export const budget = Router();',
    "budget.get('/', async (_req, res) => { res.json({ data: [] }); });",
    "budget.get('/current', async (_req, res) => { res.json({ data: null }); });",
    ...(summaryFirst ? [summary, byId] : [byId, summary]),
    "budget.patch('/:id', async (_req, res) => { res.json({ data: null }); });",
    "budget.get('/:id/expenses', async (_req, res) => { res.json({ data: [] }); });",
    '',
  ].join('\n');
};

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'routes-'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('routes Express never reaches', () => {
  it('names a fixed path below a parameter path, and says where to move it', async () => {
    const app = path.join(root, 'tracker');
    await mkdir(path.join(app, 'server/src/routes'), { recursive: true });
    await writeFile(path.join(app, 'server/src/routes/budget.ts'), BUDGET(false));
    expect(await check(app)).toEqual([
      {
        part: 'server',
        stage: 'routes',
        file: 'server/src/routes/budget.ts',
        line: 6,
        message: 'GET /summary is never reached: GET /:id on line 5 is declared first and catches it, with "summary" as its id. Move GET /summary above line 5.',
      },
    ]);
    // Above it, or another method, or another shape: all fine.
    await writeFile(path.join(app, 'server/src/routes/budget.ts'), BUDGET(true));
    expect(await check(app)).toEqual([]);
  });

  it('finds nothing in a fresh full-stack starter', async () => {
    const app = path.join(root, 'notes');
    await writeFiles('fullstack', app, 'Notes', 'Keep my notes.');
    expect(await check(app)).toEqual([]);
  });
});
