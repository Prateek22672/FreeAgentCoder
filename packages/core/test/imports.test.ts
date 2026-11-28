import { describe, expect, it } from 'vitest';
import { importsNote, missingImports } from '../src/tools/imports';
import { MemoryWorkspace } from '../src/workspace/memory';

describe('imports of files that do not exist', () => {
  // A real full-stack app: App.tsx imported a Settings page that was never written, and Vite showed its error screen.
  const ws = () =>
    new MemoryWorkspace({
      'client/src/pages/Login.tsx': 'export default function Login() { return null; }',
      'client/src/lib/api.ts': 'export const api = 1;',
      'client/src/components/index.ts': 'export {};',
      'client/src/index.css': '',
      'server/src/app.ts': 'export const app = {};',
    });

  it('finds the missing page, and nothing that is there in any of its spellings', async () => {
    const app = `import { lazy } from 'react';
import Login from "./pages/Login";
import Settings from "./pages/Settings";
import { api } from './lib/api.js';
import * as parts from './components';
import './index.css';
// import Old from './pages/Old';
const Reports = lazy(() => import('./pages/Reports'));
export { api, parts, Login, Settings, Reports };`;
    expect(await missingImports(ws(), '/client/src/App.tsx', app)).toEqual(['./pages/Settings', './pages/Reports']);
  });

  it('says so right after the write, and is quiet when every import is there', async () => {
    const workspace = ws();
    await workspace.writeFile('/client/src/App.tsx', 'import Settings from "./pages/Settings";\nexport default Settings;');
    expect(await importsNote(workspace, ['/client/src/App.tsx'])).toBe(
      'Problem in client/src/App.tsx: it imports "./pages/Settings", which does not exist yet. Write it (carry on if that is your next step), or take the import out: until then the app shows a "Failed to resolve import" error.',
    );
    await workspace.writeFile('/client/src/pages/Settings.tsx', 'export default function Settings() { return null; }');
    expect(await importsNote(workspace, ['/client/src/App.tsx'])).toBeUndefined();
    // Packages and other files are not its business.
    await workspace.writeFile('/server/src/index.ts', "import express from 'express';\nimport { app } from './app';\nexport { express, app };");
    expect(await importsNote(workspace, ['/server/src/index.ts', '/client/src/index.css'])).toBeUndefined();
  });
});

describe('names a project file does not export (the tuition app, 28 Nov)', () => {
  // desk.tsx passed only some kit parts through; Home.tsx imported StatCard from it and the build failed with TS2305.
  const kit = () =>
    new MemoryWorkspace({
      'src/components/ui.tsx': "export { KpiTile } from './widgets';\nexport function StatCard() { return null; }\nexport function Card() { return null; }\nexport type IconName = 'plus';\nexport const Modal = 1;",
      'src/components/widgets.tsx': 'export function KpiTile() { return null; }\nexport function Donut() { return null; }',
      'src/components/desk.tsx': "export { Card, type IconName } from './ui';\nexport function PageHead() { return null; }",
      'src/lib/store.ts': "export * from 'zustand';\nexport const store = 1;",
    });

  it('says which name is missing and which file beside it has it, right after the write', async () => {
    const workspace = kit();
    await workspace.writeFile('/src/pages/Home.tsx', "import { PageHead, Card, StatCard, Donut as Ring } from '../components/desk';\nexport default PageHead;");
    const note = await importsNote(workspace, ['/src/pages/Home.tsx']);
    expect(note).toContain('"../components/desk" does not export StatCard, Donut');
    expect(note).toContain('StatCard is in src/components/ui.tsx');
    expect(note).toContain('Donut is in src/components/widgets.tsx');
  });

  it('is quiet once the file passes everything through, and follows export * across files', async () => {
    const workspace = kit();
    await workspace.writeFile('/src/components/desk.tsx', "export * from './ui';\nexport function PageHead() { return null; }");
    await workspace.writeFile('/src/pages/Home.tsx', "import { PageHead, Card, StatCard, KpiTile, Modal, type IconName } from '../components/desk';\nexport default PageHead;");
    expect(await importsNote(workspace, ['/src/pages/Home.tsx'])).toBeUndefined();
  });

  it('says nothing on a guess: a star export from a package, or a default import', async () => {
    const workspace = kit();
    await workspace.writeFile('/src/pages/Store.tsx', "import { create, store } from '../lib/store';\nimport Desk from '../components/desk';\nexport default [create, store, Desk];");
    expect(await importsNote(workspace, ['/src/pages/Store.tsx'])).toBeUndefined();
  });
});
