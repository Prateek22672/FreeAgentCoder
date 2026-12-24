import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { addRecords, type RecordsArgs } from '../src/node/records';
import { addResource } from '../src/node/resource';
import { writeFiles } from '../src/node/scaffold';
import { addShopDeskTool } from '../src/node/shop-desk';
import { fieldIssues } from '../src/util/fields';
import { wiringIssues } from '../src/util/wiring';

/**
 * What the kit writes must have nothing "not wired": diagnose reports it, and the model then spends its task "fixing"
 * our own files. 15 Dec: every new full-stack app began with 5 such errors (the dashboard gave its tiles a `tone` they
 * never read), and one run rewrote the dashboard over them and crashed it.
 */

const folders: string[] = [];
afterAll(() => Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))));

const folder = async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'fac-wired-'));
  folders.push(root);
  return root;
};

const ctx = { checkpoints: { record() {} } };

async function problems(root: string): Promise<string[]> {
  const ws = new LocalWorkspace(root);
  const found = [...(await wiringIssues(ws)), ...(await fieldIssues(ws))];
  return found.map((issue) => `${'parent' in issue ? issue.parent : issue.file}:${issue.line} ${issue.message}`);
}

const SERVICES: RecordsArgs = { name: 'service', page: 'Services', currency: 'INR', fields: [{ name: 'name', type: 'text', required: true }, { name: 'price', type: 'money', required: true }] };
const BOOKINGS: RecordsArgs = { name: 'booking', page: 'Bookings', fields: [{ name: 'pet', type: 'text', required: true }, { name: 'service', type: 'choice', from: 'services' }, { name: 'day', type: 'date', required: true }, { name: 'time', type: 'time' }] };

describe('what the kit writes has nothing "not wired"', () => {
  it('a full-stack app, with a record added', async () => {
    const root = await folder();
    await writeFiles('fullstack', root, 'Notes App', 'A notes app with sign-in.');
    expect(await problems(root)).toEqual([]);
    await addResource(new LocalWorkspace(root), { name: 'note', fields: [{ name: 'title', type: 'text', required: true }, { name: 'content', type: 'longtext' }] }, ctx);
    expect(await problems(root)).toEqual([]);
  });

  it('a React desk app, with linked records pages', async () => {
    const root = await folder();
    await writeFiles('react', root, 'Pet Salon', 'A pet salon booking desk with a dashboard of bookings and services.', undefined, undefined, 'node', 'Make a pet salon booking app with a dashboard, services and bookings.');
    expect(await problems(root)).toEqual([]);
    for (const records of [SERVICES, BOOKINGS]) await addRecords(new LocalWorkspace(root), records, ctx);
    expect(await problems(root)).toEqual([]);
  });

  it('the shop desk', async () => {
    const root = await folder();
    const files: Record<string, string> = {
      'package.json': '{ "name": "bangle-box", "dependencies": { "react": "^18.3.1", "react-dom": "^18.3.1" } }',
      'index.html': '<!doctype html><div id="root"></div><script type="module" src="/src/main.jsx"></script>',
      'src/main.jsx': "import { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('root')).render(<App />);\n",
      'src/App.jsx': 'export default function App() {\n  return <main>Bangle Box</main>;\n}\n',
    };
    for (const [file, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), content);
    }
    const prepared = await addShopDeskTool.prepare!({}, { workspace: new LocalWorkspace(root), signal: new AbortController().signal, files: { record() {} }, checkpoints: ctx.checkpoints, todos: { get: () => [], set() {} }, request: 'A billing desk with stock and returns.', offered: new Set() } as never);
    if (!('content' in prepared)) await prepared.run();
    expect(await problems(root)).toEqual([]);
  });
});
