// @ts-expect-error Next ships this without types.
import { pathToRegexp } from 'next/dist/compiled/path-to-regexp';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The settings file is plain JavaScript.
import nextConfig from '../next.config.mjs';
import { ARTICLES } from '@/lib/articles';
import { openInVSCode } from '@/lib/site';

type Rule = { source: string; destination: string; permanent: boolean; has?: { type: string; value: string }[] };
const old = ((await nextConfig.redirects()) as Rule[]).filter((rule) => rule.has?.[0]?.value === 'brain-rho-roan.vercel.app');
const movesTo = (path: string) => old.find((rule) => pathToRegexp(rule.source, [], { sensitive: false, strict: false }).test(path))?.destination;

describe('the first address of the site', () => {
    it('sends the pages people read to the site’s own name, for good', () => {
        for (const path of ['/', '/guides', '/demo', '/privacy', ...ARTICLES.map((article) => `/${article.slug}`)]) {
            expect(movesTo(path), path).toMatch(/^https:\/\/www\.freeagentcoder\.com/);
        }
        expect(old.every((rule) => rule.permanent)).toBe(true);
    });

    it('stays for installed extensions, the admin, and projects kept in the browser there', () => {
        const kept = ['/api/trial/v1/chat/completions', '/api/config', '/api', '/go/gemini', '/admin', '/admin/people', '/fyxable', '/playground', '/get/vsix', '/testers', '/install', '/r/owner/repo', '/icon.svg', '/media/logo.webp'];
        for (const path of kept) expect(movesTo(path), path).toBeUndefined();
    });
});

describe('from the browser to VS Code', () => {
    it('gives the link VS Code clones from', () => {
        expect(openInVSCode('https://github.com/me/my-app')).toBe('vscode://vscode.git/clone?url=https%3A%2F%2Fgithub.com%2Fme%2Fmy-app.git');
        expect(openInVSCode('https://github.com/me/my-app/')).toBe('vscode://vscode.git/clone?url=https%3A%2F%2Fgithub.com%2Fme%2Fmy-app.git');
    });
});
