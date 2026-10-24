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
      'server/src/app.ts': 'export {};',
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
