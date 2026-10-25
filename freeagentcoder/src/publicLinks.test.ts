import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * What the Marketplace shows (the README, the support page, the package's
 * links) is public, so it may point only at the public repository,
 * FreeAgentCoder-Codeloft. FreeAgentCoder is the private codebase and answers
 * 404 to everyone else: 0.6.5's README loaded its screenshots from it, and the
 * Marketplace page showed six broken images.
 */

const root = path.resolve(__dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const PRIVATE = /(?:github\.com|raw\.githubusercontent\.com)\/Prateek22672\/FreeAgentCoder(?!-Codeloft)\b/i;

describe('public links', () => {
    it('never point at the private codebase', () => {
        for (const file of ['README.md', 'SUPPORT.md', 'CHANGELOG.md', 'package.json']) {
            const hit = read(file)
                .split('\n')
                .find((line) => PRIVATE.test(line));
            expect(hit, `${file} links the private repository`).toBeUndefined();
        }
    });

    it('load every README image from a public https address', () => {
        const images = [...read('README.md').matchAll(/<img[^>]*\bsrc="([^"]+)"|!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1] ?? m[2]!);
        expect(images.length).toBeGreaterThan(0);
        for (const url of images) {
            expect(url, url).toMatch(/^https:\/\//);
            if (/raw\.githubusercontent\.com/.test(url)) {
                expect(url, url).toMatch(/^https:\/\/raw\.githubusercontent\.com\/Prateek22672\/FreeAgentCoder-Codeloft\//);
            }
        }
    });

    it('name the public repository as the extension’s repository and issue tracker', () => {
        const pkg = JSON.parse(read('package.json')) as { repository?: { url?: string }; bugs?: { url?: string } };
        expect(pkg.repository?.url).toBe('https://github.com/Prateek22672/FreeAgentCoder-Codeloft');
        expect(pkg.bugs?.url).toBe('https://github.com/Prateek22672/FreeAgentCoder-Codeloft/issues');
    });
});
