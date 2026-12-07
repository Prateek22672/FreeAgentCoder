import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { missingPackages, newlyMissing, packageNote, packageOf } from '../src/util/packageCheck';

function project() {
    const root = mkdtempSync(path.join(tmpdir(), 'pkg-'));
    const put = (rel: string, text: string) => {
        mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        writeFileSync(path.join(root, rel), text);
    };
    put('server/package.json', JSON.stringify({ name: 'server', dependencies: { express: '^5' }, devDependencies: { '@types/cors': '^2' } }));
    mkdirSync(path.join(root, 'node_modules', 'mongoose'), { recursive: true });
    return { root, ws: new LocalWorkspace(root) };
}

describe('packages a file imports that its package.json does not list', () => {
    it('names the package, not paths, aliases or Node built-ins', () => {
        expect(['zod', '@scope/pkg/sub', 'lodash/fp', 'node:fs', 'fs', 'path/posix', './x', '@/lib/utils', '~/x', '$lib/x', 'virtual:pwa'].map(packageOf)).toEqual(['zod', '@scope/pkg', 'lodash', undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
    });

    it('lists only what Node would not find, with the install command for that folder', async () => {
        const { root, ws } = project();
        const file = path.join(root, 'server/src/app.ts');
        const found = await missingPackages(ws, file, "import express from 'express';\nimport cors from 'cors';\nimport mongoose from 'mongoose';\nimport { z } from 'zod';\nimport fs from 'node:fs';\nconst jwt = require('jsonwebtoken');\n");
        expect(found).toEqual({ missing: ['zod', 'jsonwebtoken'], folder: 'server' });
        expect(packageNote(found)).toContain('`npm install zod jsonwebtoken` in server/');
        const again = await newlyMissing(ws, file, "import { z } from 'zod';\n", "import { z } from 'zod';\nimport dayjs from 'dayjs';\n");
        expect(again.missing).toEqual(['dayjs']);
    });
});
