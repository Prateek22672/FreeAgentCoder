import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FileReadTracker } from '../src/agent/state';
import { contrast } from '../src/design/color';
import { namedColour, upgradeDesign } from '../src/design/upgradeStyles';
import { addDesignTool, bareWebApp } from '../src/node/design-tool';
import { LocalWorkspace } from '../src/node/local-workspace';
import { writeFileTool } from '../src/tools/write';

const SHOP = 'Upgrade this existing shop app into a proper billing desk. Keep the look simple: royal blue and white, no emojis.';

const folders: string[] = [];
afterAll(() => Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))));

async function project(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'fac-design-'));
  folders.push(root);
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

/** The shape of the shop app the release check upgrades. */
const SHOP_APP = {
  'package.json': '{ "name": "bangle-box", "dependencies": { "react": "^18.3.1", "react-dom": "^18.3.1" } }',
  'index.html': '<!doctype html><html><head><title>Bangle Box</title></head><body><div id="root"></div></body></html>',
  'src/main.jsx': "import React from 'react';\nimport App from './App';\nimport './styles.css';\n",
  'src/App.jsx': 'export default function App() { return <div className="page" />; }\n',
  'src/styles.css': 'body { margin: 0; font-family: system-ui; }\nmain { display: grid; grid-template-columns: 1fr 1fr; }\n',
};

const context = (root: string, request: string, offered: string[] = []) => {
  const recorded: [string, string | null][] = [];
  const ctx = {
    workspace: new LocalWorkspace(root),
    signal: new AbortController().signal,
    files: new FileReadTracker(),
    checkpoints: { record: (file: string, was: string | null) => void recorded.push([file, was]) },
    todos: { get: () => [], set() {} },
    request,
    offered: new Set(offered),
  } as never;
  return { ctx, recorded };
};

const run = async (root: string, request = SHOP, folder?: string) => {
  const { ctx, recorded } = context(root, request);
  const prepared = await addDesignTool.prepare!(folder === undefined ? {} : { folder }, ctx);
  return { result: 'content' in prepared ? prepared : await prepared.run(), recorded };
};

const token = (css: string, name: string) => new RegExp(`--${name}: ([^;]+);`).exec(css)![1]!;

describe('the colour a brief names', () => {
  it('is taken when it is said about the look, and not when it is about the goods', () => {
    expect(namedColour(SHOP)?.name).toBe('royal blue');
    expect(namedColour('Make it a dark theme with purple buttons')?.name).toBe('purple');
    expect(namedColour('Use #b91c1c for it')?.hex).toBe('#b91c1c');
    expect(namedColour('A billing app for a green tea shop. Add stock and invoices.')).toBeUndefined();
    expect(namedColour('Track red wine bottles.')).toBeUndefined();
  });
});

describe('the design for an app that is already there', () => {
  it('wears the colour asked for, and reads', () => {
    const design = upgradeDesign(SHOP, 'bangle-box');
    expect(design.colour).toBe('royal blue');
    expect(token(design.css, 'accent')).toBe('#2347C5');
    expect(contrast(token(design.css, 'on-accent'), token(design.css, 'accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(design.css, 'ink'), token(design.css, 'page'))).toBeGreaterThanOrEqual(7);
    expect(design.css).toMatch(/^@import url\('https:\/\/(?:fonts\.googleapis\.com|api\.fontshare\.com)\//);
    expect(design.css).not.toContain('gradient(');
  });

  it('wears a reference design when no colour is named, and every one of them reads', () => {
    const worn = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const design = upgradeDesign('Add screens for stock and bills to this app', `app-${i}`);
      worn.add(design.themeId);
      expect(design.colour).toBeUndefined();
      expect(contrast(token(design.css, 'on-accent'), token(design.css, 'accent')), design.themeId).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token(design.css, 'muted'), token(design.css, 'surface')), design.themeId).toBeGreaterThanOrEqual(4.4);
      expect(contrast(token(design.css, 'accent-text'), token(design.css, 'surface')), design.themeId).toBeGreaterThanOrEqual(4.5);
    }
    expect(worn.size).toBeGreaterThan(3);
  });
});

describe('add_design', () => {
  it('replaces the bare stylesheet of the shop app, keeping the old one for undo', async () => {
    const root = await project(SHOP_APP);
    const { result, recorded } = await run(root);
    expect(result.content).toContain('src/styles.css is now the app');
    expect(result.content).toContain('className="app"');
    const css = await readFile(path.join(root, 'src/styles.css'), 'utf8');
    expect(css).toContain('--accent: #2347C5');
    expect(css).toContain('.side');
    // A screen wrapped in a box of its own keeps its spacing, and a two-line button is a tile (15 Dec: neither did).
    expect(css).toContain('.main > div:only-child:not(');
    expect(css).toContain('button:has(> br)');
    expect(recorded.map(([, was]) => was)).toEqual([SHOP_APP['src/styles.css']]);
    // Once worn it is a design of the app's own: not offered again.
    expect(await bareWebApp(new LocalWorkspace(root))).toBeUndefined();
  });

  it('adds a stylesheet and its line where there is none, in a plain page and in a folder of its own', async () => {
    const root = await project({ 'site/index.html': '<!doctype html><html><head><title>Till</title></head><body></body></html>' });
    const { result } = await run(root);
    expect(result.content).toContain('class="app"');
    expect(await readFile(path.join(root, 'site/index.html'), 'utf8')).toContain('<link rel="stylesheet" href="design.css">');
    expect(await readFile(path.join(root, 'site/design.css'), 'utf8')).toContain(":root {");

    const react = await project({ 'package.json': '{ "dependencies": { "react": "^18" } }', 'src/main.jsx': "import React from 'react';\nimport App from './App';\n\nrender(<App />);\n" });
    await run(react);
    expect(await readFile(path.join(react, 'src/main.jsx'), 'utf8')).toContain("import App from './App';\nimport './design.css';\n");
  });

  it('leaves an app with a design of its own alone', async () => {
    const tailwind = await project({ ...SHOP_APP, 'package.json': '{ "dependencies": { "react": "^18" }, "devDependencies": { "tailwindcss": "^4" } }' });
    const styled = await project({ ...SHOP_APP, 'src/styles.css': '.card { padding: 1px; }\n'.repeat(400) });
    const server = await project({ 'package.json': '{ "dependencies": { "express": "^5" } }' });
    for (const root of [tailwind, styled, server]) {
      expect(await bareWebApp(new LocalWorkspace(root))).toBeUndefined();
      expect((await run(root)).result.content).toContain('Not added');
    }
  });

  it('sends hand-written styling back once when the design is on offer and not yet used', async () => {
    const root = await project(SHOP_APP);
    const long = '.sidebar { transform: translateX(-100%); }\n'.repeat(80);
    const write = async (offered: string[]) => {
      const { ctx } = context(root, SHOP, offered);
      const prepared = await writeFileTool.prepare!({ path: 'src/pages.css', content: long }, ctx);
      return 'content' in prepared ? prepared.content : 'written';
    };
    expect(await write([])).toBe('written');
    expect(await write(['add_design', 'write_file'])).toContain('Call add_design first');
    expect(await write(['add_design', 'write_file'])).toBe('written');
  });
});
