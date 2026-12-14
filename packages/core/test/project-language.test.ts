import { describe, expect, it } from 'vitest';
import { keepsJavaScript, sameNameModule } from '../src/util/projectLanguage';
import { writeFileTool } from '../src/tools/write';
import { isPrepared } from '../src/tools/types';
import { MemoryWorkspace } from '../src/workspace/memory';

/**
 * The desk upgrade of 8 Dec: a JavaScript shop app (main.jsx imports './App', App.jsx) got an App.tsx and eleven other
 * TypeScript files beside it. Vite loads App.jsx before App.tsx, so the new desk was never shown, and checking the
 * TypeScript cost most of 7.9M tokens.
 */
const SHOP = {
  '/package.json': '{ "name": "shop", "dependencies": { "react": "^18.3.1" }, "devDependencies": { "vite": "^5.4.0" } }',
  '/vite.config.js': 'export default {};\n',
  '/src/main.jsx': "import App from './App';\n",
  '/src/App.jsx': 'export default function App() { return null; }\n',
  '/src/data.js': 'export const items = [];\n',
};

function ctx(ws: MemoryWorkspace, request: string) {
  return {
    workspace: ws,
    request,
    signal: new AbortController().signal,
    files: { markRead() {}, readMtime: () => undefined, markLinesFresh() {}, markLinesMoved() {}, linesMovedFrom: () => undefined },
    checkpoints: { record() {} },
    todos: { get: () => [], set() {} },
  } as never;
}

describe('a new file another of its name would hide', () => {
  it('refuses App.tsx beside App.jsx and says to change App.jsx', async () => {
    const ws = new MemoryWorkspace(SHOP);
    const note = await sameNameModule(ws, ws.resolve('src/App.tsx'), 'src/App.tsx');
    expect(note).toContain('src/App.jsx is already there');
    expect(note).toContain('Change src/App.jsx in place');
  });

  it('lets a file with a name of its own, a test file and a .d.ts through', async () => {
    const ws = new MemoryWorkspace({ ...SHOP, '/src/App.css': 'body{}' });
    expect(await sameNameModule(ws, ws.resolve('src/pages/Billing.jsx'), 'src/pages/Billing.jsx')).toBeUndefined();
    expect(await sameNameModule(ws, ws.resolve('src/App.test.jsx'), 'src/App.test.jsx')).toBeUndefined();
    expect(await sameNameModule(ws, ws.resolve('src/data.d.ts'), 'src/data.d.ts')).toBeUndefined();
  });
});

describe('a JavaScript project stays JavaScript', () => {
  const ask = 'Upgrade this existing shop app into a proper billing desk. Front end only, saved in the browser.';

  it('refuses a new .ts or .tsx file and names the .js or .jsx to write instead', async () => {
    const ws = new MemoryWorkspace(SHOP);
    expect(await keepsJavaScript(ws, ws.resolve('src/types.ts'), 'src/types.ts', ask)).toContain('Write src/types.js instead');
    expect(await keepsJavaScript(ws, ws.resolve('src/pages/Billing.tsx'), 'src/pages/Billing.tsx', ask)).toContain('Write src/pages/Billing.jsx instead');
  });

  it('allows TypeScript when the person asked for it, or the project already has it', async () => {
    const ws = new MemoryWorkspace(SHOP);
    expect(await keepsJavaScript(ws, ws.resolve('src/types.ts'), 'src/types.ts', `${ask} Move it to TypeScript.`)).toBeUndefined();
    const typed = new MemoryWorkspace({ ...SHOP, '/tsconfig.json': '{}' });
    expect(await keepsJavaScript(typed, typed.resolve('src/types.ts'), 'src/types.ts', ask)).toBeUndefined();
    const installed = new MemoryWorkspace({ ...SHOP, '/package.json': '{ "devDependencies": { "typescript": "^5.6.0" } }' });
    expect(await keepsJavaScript(installed, installed.resolve('src/types.ts'), 'src/types.ts', ask)).toBeUndefined();
  });

  it('leaves a project with no .jsx files and a folder with no package.json alone', async () => {
    const plain = new MemoryWorkspace({ '/package.json': '{}', '/src/index.js': '' });
    expect(await keepsJavaScript(plain, plain.resolve('src/util.ts'), 'src/util.ts', ask)).toBeUndefined();
    const loose = new MemoryWorkspace({ '/notes/a.jsx': '' });
    expect(await keepsJavaScript(loose, loose.resolve('notes/b.ts'), 'notes/b.ts', ask)).toBeUndefined();
  });

  it('is what write_file answers, and nothing is written', async () => {
    const ws = new MemoryWorkspace(SHOP);
    const app = await writeFileTool.prepare({ path: 'src/App.tsx', content: 'export default function App() {\n  return null;\n}\n' }, ctx(ws, ask));
    expect(isPrepared(app)).toBe(false);
    expect((app as { content: string }).content).toContain('src/App.jsx is already there');
    const types = await writeFileTool.prepare({ path: 'src/types.ts', content: 'export interface Item {\n  id: string;\n}\n' }, ctx(ws, ask));
    expect(isPrepared(types)).toBe(false);
    expect((types as { content: string }).content).toContain('this project is JavaScript');
    expect(await ws.stat(ws.resolve('src/types.ts'))).toBeNull();
    const page = await writeFileTool.prepare({ path: 'src/pages/Billing.jsx', content: 'export default function Billing() {\n  return null;\n}\n' }, ctx(ws, ask));
    expect(isPrepared(page)).toBe(true);
  });
});
