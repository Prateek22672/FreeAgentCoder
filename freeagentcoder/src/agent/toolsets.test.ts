import { describe, expect, it } from 'vitest';
import { ANALYSIS_DECK_TOOLS, DECK_TOOLS, drivesABrowser, MACHINE_TOOLS, onlyADeck, QUICK_TOOLS, READ_TOOLS, toolsFor, wantsAnalysis, wantsBrowser } from './toolsets';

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
        expect(build).toContain('check_api');
    });

    it('leaves the API check and the environment check out of a new front-end-only build (their definitions ride on every step)', () => {
        const front = toolsFor({ tier: 'deep', newBuild: true, frontEnd: true })!;
        expect(front).not.toContain('check_api');
        expect(front).not.toContain('inspect_environment');
        expect(front).toEqual(expect.arrayContaining(['create_project', 'check_page', 'test_app', 'diagnose', 'add_records']));
        // Built with the kit: no library docs (28 Nov: never called, about 200 tokens a request).
        expect(front).not.toContain('library_docs');
        // Changing an existing app keeps every tool.
        expect(toolsFor({ tier: 'deep', frontEnd: true })).toContain('check_api');
        expect(toolsFor({ tier: 'deep', frontEnd: true })).toContain('library_docs');
    });

    it('offers add_design only for an app with bare styling, on a task that can write files', () => {
        expect(toolsFor({ tier: 'deep', design: true })).toContain('add_design');
        expect(toolsFor({ tier: 'fast', design: true })).toContain('add_design');
        expect(toolsFor({ tier: 'deep' })).not.toContain('add_design');
        expect(toolsFor({ tier: 'deep', design: true, explain: true })).not.toContain('add_design');
    });

    it('offers add_motion only for making a site that is there look better, on a task that can write files', () => {
        expect(toolsFor({ tier: 'deep', motion: true })).toContain('add_motion');
        expect(toolsFor({ tier: 'fast', motion: true })).toContain('add_motion');
        expect(toolsFor({ tier: 'deep' })).not.toContain('add_motion');
        expect(toolsFor({ tier: 'deep', motion: true, explain: true })).not.toContain('add_motion');
    });

    it('offers apply_look only when a new look was asked for, on a task that can write files', () => {
        expect(toolsFor({ tier: 'deep', motion: true, newLook: true })).toContain('apply_look');
        expect(toolsFor({ tier: 'deep', motion: true })).not.toContain('apply_look');
        expect(toolsFor({ tier: 'deep', motion: true, newLook: true, explain: true })).not.toContain('apply_look');
    });

    it('offers add_shop_desk in place of add_design when a bare app is to become a billing desk', () => {
        const tools = toolsFor({ tier: 'deep', design: true, shopDesk: true });
        expect(tools).toContain('add_shop_desk');
        expect(tools).not.toContain('add_design');
        expect(toolsFor({ tier: 'deep', shopDesk: true })).not.toContain('add_shop_desk');
    });

    it('leaves fetch_url out of a new app build unless the request gives an address or it is a document', () => {
        expect(toolsFor({ tier: 'deep', newBuild: true, frontEnd: true })).not.toContain('fetch_url');
        expect(toolsFor({ tier: 'deep', newBuild: true, fullstack: true })).not.toContain('fetch_url');
        expect(toolsFor({ tier: 'deep', newBuild: true, frontEnd: true, links: true })).toContain('fetch_url');
        expect(toolsFor({ tier: 'deep', newBuild: true, fullstack: true, documents: true })).toContain('fetch_url');
        // Changing an app that is there, and a new build of another kind, keep it.
        expect(toolsFor({ tier: 'deep', frontEnd: true })).toContain('fetch_url');
        expect(toolsFor({ tier: 'deep', newBuild: true })).toContain('fetch_url');
    });

    it('gives a new build the browser only when the person asked for one (check_page and test_app cover a build)', () => {
        expect(toolsFor({ tier: 'deep', newBuild: true, frontEnd: true, browser: true })).not.toContain('browser');
        expect(toolsFor({ tier: 'deep', newBuild: true, frontEnd: true, browser: true, drives: true })).toContain('browser');
        // Changing an existing app about a page keeps it.
        expect(toolsFor({ tier: 'deep', browser: true })).toContain('browser');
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

    // Where the data is kept is not a browser to drive (29 Nov: the tuition app lost its page check and clicked through its
    // pages for 64 steps because the prompt said "save in the browser").
    it.each([
        "Make a small app for a home tuition teacher: students, monthly fees and a simple dashboard. Front end only, save in the browser.",
        "Make a booking app for a small pet grooming salon with a simple landing page. Front end only, save in the browser.",
        'a todo list whose items are stored in the browser',
        'keep the cart in my browser between visits',
    ])('knows "%s" only keeps data in the browser', (text) => {
        expect(drivesABrowser(text)).toBe(false);
    });

    it('still knows a request to use the browser in the same prompt', () => {
        expect(drivesABrowser('Save the notes in the browser, then open it in the browser and go through the sign up')).toBe(true);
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


describe('an analysis document', () => {
    const vizag = "House purchase onetime investment 1 Cr vs investment in mutual fund in vizag,  show mf advantage then individual house property and add house registration charges and after 5 years to compate tax also. explain the mf advantage to investor and return 12% in mf and house property return as per vizag date should take. Need pdf. So I need perfect points to show and to present to the investor. So I'll ask it to make a presentation in a PDF format.";

    it('is told from a pitch deck by the figures it has to find and work out', () => {
        expect(wantsAnalysis(vizag)).toBe(true);
        expect(wantsAnalysis('compare a 20 lakh home loan at 8.5% with renting')).toBe(true);
        expect(wantsAnalysis('create a presentation on climate change for my class')).toBe(false);
        expect(wantsAnalysis('make a deck about our new product launch')).toBe(false);
    });

    it('is still only a deck when a PDF copy is asked for', () => {
        expect(onlyADeck(vizag)).toBe(true);
        expect(onlyADeck('write a pdf report of the house vs fund numbers')).toBe(false);
    });

    it('gets research, a script to compute with and make_deck, but no stock photos', () => {
        const tools = toolsFor({ tier: 'deep', documents: true, deck: true, analysis: true })!;
        expect(tools).toEqual(ANALYSIS_DECK_TOOLS);
        expect(tools).toEqual(expect.arrayContaining(['web_search', 'fetch_url', 'run_command', 'write_file', 'make_deck', 'inspect_environment']));
        expect(tools).not.toContain('find_image');
        expect(toolsFor({ tier: 'deep', documents: true, deck: true })).toEqual(DECK_TOOLS);
        expect(toolsFor({ tier: 'deep', documents: true, analysis: true })).toContain('web_search');
    });
});

describe('a question about this computer', () => {
    it('gets commands and reading only: nothing that edits files or stops a process', () => {
        expect(toolsFor({ tier: 'fast', machine: true })).toEqual(MACHINE_TOOLS);
        expect(MACHINE_TOOLS).toContain('run_command');
        for (const tool of ['edit_file', 'write_file', 'process']) {
            expect(MACHINE_TOOLS).not.toContain(tool);
        }
    });
});
