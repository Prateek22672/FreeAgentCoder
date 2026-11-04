import { describe, expect, it } from 'vitest';
import { drivesABrowser, QUICK_TOOLS, READ_TOOLS, toolsFor, wantsBrowser } from './toolsets';

describe('toolsFor', () => {
    it('gives each kind of task only the tools it uses', () => {
        expect(toolsFor({ tier: 'fast', general: true })).toEqual([]);
        expect(toolsFor({ tier: 'deep', explain: true })).toEqual(READ_TOOLS);
        expect(toolsFor({ tier: 'fast' })).toEqual(QUICK_TOOLS);
        const change = toolsFor({ tier: 'deep' })!;
        expect(change).toContain('search_code');
        expect(change).not.toContain('find_image');
        expect(toolsFor({ tier: 'deep', test: true, general: true })).toBeUndefined();
        const build = toolsFor({ tier: 'deep', newBuild: true })!;
        expect(build).toContain('write_file');
        expect(build).toContain('check_page');
        expect(build).not.toContain('search_code');
    });

    it('adds the image and document tools only where the result is visual', () => {
        expect(toolsFor({ tier: 'deep', newBuild: true, documents: true })).toEqual(expect.arrayContaining(['find_image', 'check_document']));
        expect(toolsFor({ tier: 'deep', newBuild: true, visual: true })).toContain('find_image');
        expect(toolsFor({ tier: 'deep', newBuild: true, visual: true })).not.toContain('check_document');
        expect(toolsFor({ tier: 'fast' })).not.toContain('find_image');
    });
});

describe('the browser', () => {
    it('comes only with a task about a page, because its definition is paid for on every step', () => {
        expect(toolsFor({ tier: 'deep' })).not.toContain('browser');
        expect(toolsFor({ tier: 'fast' })).not.toContain('browser');
        expect(toolsFor({ tier: 'deep', browser: true })).toContain('browser');
        expect(toolsFor({ tier: 'fast', browser: true })).toContain('browser');
        expect(toolsFor({ tier: 'fast', explain: true, browser: true })).toEqual([...READ_TOOLS, 'browser']);
    });

    it('takes the place of check_page when the person said to use a browser', () => {
        const told = toolsFor({ tier: 'deep', drives: true })!;
        expect(told).toContain('browser');
        expect(told).not.toContain('check_page');
        expect(toolsFor({ tier: 'deep', browser: true })).toContain('check_page');
        expect(toolsFor({ tier: 'fast', drives: true })).toContain('browser');
    });

    it('is not offered for a document or a deck, whatever the words', () => {
        expect(toolsFor({ tier: 'deep', newBuild: true, documents: true, deck: true, browser: true })).not.toContain('browser');
        expect(toolsFor({ tier: 'deep', editing: true, browser: true })).not.toContain('browser');
    });

    it.each([
        'open index.html in the browser and go through it',
        'use a browser to check the sign up',
        'click Sign up on https://example.com and tell me what happens',
        'open it in a new tab',
        'walk through the checkout on my site',
    ])('knows "%s" takes a real browser', (text) => {
        expect(drivesABrowser(text)).toBe(true);
    });

    it.each(['read this page: https://example.com', 'what does this project do?', 'npm test fails, fix it', 'who founded Stripe?'])('knows "%s" does not', (text) => {
        expect(drivesABrowser(text)).toBe(false);
    });

    it('is left out of work with no page in it', () => {
        expect(wantsBrowser('npm test fails, fix it')).toBe(false);
        expect(wantsBrowser('rename this function everywhere')).toBe(false);
        expect(wantsBrowser('build me a portfolio')).toBe(true);
        expect(wantsBrowser('the login form on my site is broken')).toBe(true);
    });
});

describe('a presentation task', () => {
    it('gets only what make_deck needs: no scripts, no commands, no docs lookups', async () => {
        const { DECK_TOOLS } = await import('./toolsets');
        expect(toolsFor({ tier: 'deep', newBuild: true, documents: true, deck: true })).toEqual(DECK_TOOLS);
        expect(DECK_TOOLS).not.toContain('write_file');
        expect(DECK_TOOLS).not.toContain('run_command');
        expect(DECK_TOOLS).toEqual(expect.arrayContaining(['find_image', 'make_deck']));
    });
});

