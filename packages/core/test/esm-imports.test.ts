import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { addEsmExtensions } from '../src/util/esmImports';
import { LocalWorkspace } from '../src/node/local-workspace';

/** A full-stack project as our starter lays it out: a NodeNext server and a Vite client. */
function project() {
    const root = mkdtempSync(path.join(tmpdir(), 'esm-'));
    const put = (rel: string, text: string) => {
        mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        writeFileSync(path.join(root, rel), text);
    };
    put('server/package.json', '{ "type": "module" }');
    put('server/tsconfig.json', '{\n  // Node ESM\n  "compilerOptions": { "module": "NodeNext", "moduleResolution": "NodeNext", },\n}');
    put('server/src/db.ts', 'export const db = 1;\n');
    put('server/src/routes/index.ts', 'export const routes = [];\n');
    put('client/package.json', '{ "type": "module" }');
    put('client/tsconfig.json', '{ "compilerOptions": { "moduleResolution": "bundler" } }');
    put('client/vite.config.ts', 'export default {};\n');
    put('client/src/App.tsx', 'export default function App() { return null; }\n');
    return { root, ws: new LocalWorkspace(root) };
}

describe('relative imports in code Node runs as ES modules', () => {
    it('get ".js" (or "/index.js" for a folder) in the server, including modules not written yet', async () => {
        const { root, ws } = project();
        const file = path.join(root, 'server/src/app.ts');
        const source = "import { db } from './db';\nimport { routes } from './routes';\nimport { Note } from './models/note';\nimport express from 'express';\nimport cfg from './config.json' with { type: 'json' };\nconst m = await import('./db');\nexport * from './db';\n";
        const { content, fixed } = await addEsmExtensions(ws, file, source);
        expect(content).toContain("from './db.js'");
        expect(content).toContain("from './routes/index.js'");
        expect(content).toContain("from './models/note.js'");
        expect(content).toContain("import('./db.js')");
        expect(content).toContain("export * from './db.js'");
        expect(content).toContain("from 'express'");
        expect(content).toContain("from './config.json'");
        expect(fixed).toEqual(['./db', './routes', './models/note']);
    });

    it('are left alone in a bundled client, and when they already have one', async () => {
        const { root, ws } = project();
        const client = await addEsmExtensions(ws, path.join(root, 'client/src/main.tsx'), "import App from './App';\n");
        expect(client.fixed).toEqual([]);
        const done = await addEsmExtensions(ws, path.join(root, 'server/src/x.ts'), "import { db } from './db.js';\n");
        expect(done.fixed).toEqual([]);
    });
});
