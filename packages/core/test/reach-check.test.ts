import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { reachCheck } from '../src/node/reachCheck';
import { addResource } from '../src/node/resource';
import { writeFiles } from '../src/node/scaffold';

let root: string;
const ctx = { checkpoints: { record() {} } };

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

const check = async (app: string) => {
  const client = path.join(app, 'client');
  return reachCheck(new LocalWorkspace(app), { dir: client, name: 'client' }, await filesOf(client));
};

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'reach-'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('pages nobody can reach', () => {
  it('finds none in a fresh starter, an app or a business site, nor after add_resource', async () => {
    const app = path.join(root, 'spendwise');
    await writeFiles('fullstack', app, 'SpendWise', 'Track what I spend.');
    expect(await check(app)).toEqual([]);
    expect(await addResource(new LocalWorkspace(app), { name: 'expense', fields: [{ name: 'title', type: 'text', required: true }] }, ctx)).toMatch(/^Added expenses/);
    expect(await check(app)).toEqual([]);

    const salon = path.join(root, 'salon');
    await writeFiles('fullstack', salon, 'Glow Hair Salon', 'Book a haircut at a salon in Pune.');
    expect(await check(salon)).toEqual([]);
  });

  it('names a page that only an API call mentions, as a real run left its expenses page', async () => {
    const app = path.join(root, 'tracker');
    await writeFiles('fullstack', app, 'Expense Tracker', 'Track what I spend.');
    await addResource(new LocalWorkspace(app), { name: 'expense', fields: [{ name: 'title', type: 'text', required: true }] }, ctx);
    // As the run had it: the page in the router, its own api('/expenses') calls, and no menu entry.
    const menu = path.join(app, 'client/src/data/app.ts');
    await writeFile(menu, (await readFile(menu, 'utf8')).replace(/ {2}\{ to: '\/expenses'[^\n]*\n/, ''));
    const problems = await check(app);
    expect(problems).toEqual([
      {
        part: 'client',
        stage: 'design',
        file: 'client/src/router.tsx',
        message: "/expenses is a page nobody can reach: no link, menu entry or redirect points to it. Add { to: '/expenses', label: '…' } to src/data/app.ts: it shows in the signed-in app's side panel and as a tile on the dashboard.",
      },
    ]);

    // Any one way there will do: a link, a menu entry written as JSON, navigate().
    const dashboard = path.join(app, 'client/src/pages/Dashboard.tsx');
    const before = await readFile(dashboard, 'utf8');
    for (const way of ['<Link to="/expenses">Expenses</Link>', 'const menu = [{ "href": "/expenses" }];', "navigate('/expenses');"]) {
      await writeFile(dashboard, `${before}\n// ${way}\n`);
      expect(await check(app)).toEqual([]);
    }
  });
});
