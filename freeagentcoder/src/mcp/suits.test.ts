import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOG } from './catalog';
import { suitsProject } from './suits';

describe('the MCP servers offered in Settings', () => {
    let root: string | undefined;
    afterEach(async () => {
        if (root) {await rm(root, { recursive: true, force: true });}
    });

    it('say what gets better once each is connected, and where a token comes from', () => {
        for (const entry of CATALOG) {expect(entry.better.length, entry.id).toBeGreaterThan(30);}
        expect(CATALOG.find((e) => e.id === 'github')!.secret!.link).toBe('https://github.com/settings/personal-access-tokens/new');
    });

    it('are suggested for a project from what it already uses, and none for an empty folder', async () => {
        root = await mkdtemp(path.join(tmpdir(), 'fac-suits-'));
        expect(await suitsProject(root)).toEqual({});
        await mkdir(path.join(root, '.git'));
        await writeFile(path.join(root, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/someone/shop.git\n');
        await writeFile(path.join(root, 'package.json'), JSON.stringify({ dependencies: { react: '^19.0.0', '@supabase/supabase-js': '^2.0.0', stripe: '^18.0.0' } }));
        await writeFile(path.join(root, 'vercel.json'), '{}');
        expect(await suitsProject(root)).toEqual({
            github: 'it is on GitHub',
            supabase: 'it uses Supabase',
            vercel: 'it deploys to Vercel',
            stripe: 'it takes payments with Stripe',
            playwright: 'it has screens to click through',
            context7: 'it uses npm packages',
        });
        // Every suggestion names a server the catalogue has.
        for (const id of Object.keys(await suitsProject(root))) {expect(CATALOG.some((e) => e.id === id), id).toBe(true);}
    });
});
