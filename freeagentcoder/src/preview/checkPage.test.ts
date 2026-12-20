import { googleButtonScript } from '../agent/signInCheck';
import { KIT_STATIC } from '@agentic/core';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import * as http from 'node:http';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { browserCandidates, checkPage, describeReport, findBrowser, parseConsole, probeScript, readDom, readProbe, scriptProvedNothing, type PageReport } from './checkPage';
import { checkPageTool, isBlank, pageFeedback, pageProblem, PagePreviews, previewLocation, NOT_NEEDED } from './pages';
import { injectInto, isLocalAddress } from './probeProxy';
import { startStaticServer, type StaticServer } from './staticServer';

const report = (over: Partial<PageReport> = {}): PageReport => ({ errors: [], warnings: [], title: 'Game', text: 'Roll', elements: 9, layout: [], phoneLayout: [], quality: [], ...over });

describe('reading the browser log', () => {
    const log = [
        '[19984:9744:1002/185137.540:INFO:CONSOLE:61] "Uncaught TypeError: Cannot convert undefined or null to object", source: http://127.0.0.1:64610/js/board.js (61)',
        '[20884:22656:1002/185141.428:INFO:CONSOLE:5645] "[ProtocolLaunch] handler constructed; wiring port events.", source: chrome-extension://ndcp/background.rollup.js (5645)',
        '[20884:22656:1002/185140.949:ERROR:chrome\\browser\\task_manager\\providers\\fallback_task_provider.cc:126] Every renderer should have at least one task.',
        '[1:2:1002/1.1:ERROR:CONSOLE(0)] "Failed to load resource: the server responded with a status of 404 (Not Found)", source: http://127.0.0.1:64610/favicon.ico (0)',
        '[1:2:1002/1.1:ERROR:CONSOLE(0)] "Failed to load resource: the server responded with a status of 404 (Not Found)", source: http://127.0.0.1:64610/css/missing.css (0)',
        '[1:2:1002/1.1:WARNING:CONSOLE(12)] "Deprecated API", source: http://127.0.0.1:64610/js/ui.js (12)',
        '[1:2:1002/1.1:INFO:CONSOLE(3)] "game started", source: http://127.0.0.1:64610/js/game.js (3)',
        '[1:2:1002/1.1:INFO:CONSOLE:61] "Uncaught TypeError: Cannot convert undefined or null to object", source: http://127.0.0.1:64610/js/board.js (61)',
    ].join('\r\n');

    it('keeps the page’s own errors, once each, with the file and line', () => {
        const { errors, warnings } = parseConsole(log, 'http://127.0.0.1:64610');
        expect(errors).toEqual([
            'Uncaught TypeError: Cannot convert undefined or null to object (js/board.js:61)',
            'Failed to load resource: the server responded with a status of 404 (Not Found) (css/missing.css:0)',
        ]);
        expect(warnings).toEqual(['Deprecated API (js/ui.js:12)']);
    });

    it('finds nothing in a clean log', () => {
        expect(parseConsole('[1:2:3:INFO:CONSOLE(3)] "ready", source: http://x/a.js (3)\n')).toEqual({ errors: [], warnings: [] });
    });
});

describe('reading the page', () => {
    it('gives the title and the text a person would see', () => {
        const dom = readDom('<html><head><title>Snake &amp; Ladder</title><style>p{color:red}</style></head><body><h1>Snake &amp; Ladder</h1><script>let hidden = 1;</script><button>Roll dice</button></body></html>');
        expect(dom).toEqual({ title: 'Snake & Ladder', text: 'Snake & Ladder Roll dice', elements: 2 });
    });
});

describe('finding a browser', () => {
    it('looks where Chrome and Edge are installed on each system', () => {
        const windows = browserCandidates('win32', { PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' });
        expect(windows).toContain('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
        expect(windows).toContain('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe');
        expect(browserCandidates('darwin', {})[0]).toBe('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
        expect(browserCandidates('linux', { PATH: '/usr/bin:/snap/bin' })).toContain('/snap/bin/chromium');
    });

    it('takes the first one that exists, or none', async () => {
        const env = { PATH: '/usr/bin' };
        expect(await findBrowser('linux', env, async (file) => file === '/usr/bin/chromium')).toBe('/usr/bin/chromium');
        expect(await findBrowser('linux', env, async () => false)).toBeUndefined();
    });
});

describe('describing a report', () => {
    it('says once what has not changed since the last check, and after three the same, to fix or leave it (21 Nov: 54 repeats)', () => {
        const notes = { layout: ['No stylesheet has a rule for the classes mock-typing (on 4 elements).'], text: 'Paws & Claws Home Services '.repeat(40) };
        const first = describeReport('http://localhost:8080', report(notes));
        expect(first).toContain('mock-typing');
        expect(first).toContain('Text on the page: Paws');
        const second = describeReport('http://localhost:8080', report({ ...notes, scriptResult: '{"rows":0}' }), report(notes), 2);
        expect(second).toContain('Your script returned: {"rows":0}');
        expect(second).not.toContain('mock-typing');
        expect(second).not.toContain('Text on the page:');
        expect(second).toContain('The layout and quality notes are the same as the last check of this page.');
        expect(second).toContain('The text on the page is the same as the last check.');
        expect(second.length).toBeLessThan(first.length / 3);
        const third = describeReport('http://localhost:8080', report(notes), report(notes), 3);
        expect(third).toContain('fix them now, or leave them and say so in your reply');
        // A page that changed is described in full.
        expect(describeReport('http://localhost:8080', report({ ...notes, text: 'Bookings 2' }), report(notes), 2)).toContain('Text on the page: Bookings 2');
    });

    it('leads with the errors', () => {
        const text = describeReport('game/index.html', report({ errors: ['Uncaught ReferenceError: board is not defined (js/ui.js:4)'] }));
        expect(text.split('\n')[0]).toBe('Loaded game/index.html in a browser: 1 error.');
        expect(text).toContain('- Uncaught ReferenceError: board is not defined (js/ui.js:4)');
        expect(describeReport('a.html', report({ title: '', text: '', elements: 0 }))).toContain('no errors');
    });

    it('says what the script returned, or why it failed', () => {
        expect(describeReport('a.html', report({ scriptResult: '{"position":"5"}' }))).toContain('Your script returned: {"position":"5"}');
        expect(describeReport('a.html', report({ scriptError: 'roll is null' }))).toContain('Your script threw: roll is null');
        expect(describeReport('a.html', report({ layout: ['div#board cuts off its content: 640px wide inside 432px.'] }))).toContain('- div#board cuts off its content');
    });

    it('counts a script that returned nothing as a failed check, never a pass (run 9: eleven green checks on "undefined")', () => {
        const none = describeReport('http://localhost:5173/', report({ scriptResult: 'undefined' }));
        expect(none).toContain('returned nothing');
        expect(none).toContain('counts as failed');
        expect(none).not.toContain('Your script returned: undefined');
        expect(describeReport('a.html', report({ scriptResult: '{}' }))).toContain('an empty object');
        // An empty list or false is an answer: no errors found, the box is unticked.
        for (const answer of ['[]', 'false', '0', '""', 'null']) {
            expect(scriptProvedNothing(answer), answer).toBeUndefined();
        }
    });

    it('puts what a script hit first, and leaves the page notes to the plain check', () => {
        const notes = { quality: ['No meta description (the text search results show under the title).'], warnings: ['A font failed to load'] };
        const scripted = describeReport('http://localhost:5174/login', report({ ...notes, scriptError: '"Dashboard" never appeared.' })).split('\n');
        expect(scripted[1]).toBe('Your script threw: "Dashboard" never appeared.');
        expect(scripted.join('\n')).not.toContain('Quality');
        expect(describeReport('http://localhost:5174/login', report(notes))).toContain('Quality (fix when it is your page):');
    });
});

describe('what sends the agent back', () => {
    it('is a crash or a blank page, every time', () => {
        expect(pageProblem(report())).toBeUndefined();
        expect(pageFeedback('a.html', report())).toBeUndefined();
        expect(pageProblem(report({ errors: ['Uncaught TypeError: x (js/a.js:1)'] }))).toBe('1 error: Uncaught TypeError: x (js/a.js:1)');
        expect(isBlank(report({ text: '', elements: 0 }))).toBe(true);
        expect(pageFeedback('a.html', report({ text: '', elements: 1 }))).toContain('The page is blank');
    });

    it('is content that does not fit, once only', () => {
        const cut = report({ layout: ['div#board cuts off its content: 640px wide inside 432px.'] });
        expect(pageFeedback('a.html', cut, true)).toContain('part of the page does not fit');
        expect(pageFeedback('a.html', cut, false)).toBeUndefined();
    });
});

describe('where a page is served from', () => {
    const workspace = path.resolve('/work/space');

    it('serves the project folder the page is in, not the whole workspace', () => {
        expect(previewLocation(workspace, 'snake-and-ladder/index.html')).toEqual({ root: path.join(workspace, 'snake-and-ladder'), urlPath: '/' });
        expect(previewLocation(workspace, 'site/pages/about us.html')).toEqual({ root: path.join(workspace, 'site'), urlPath: '/pages/about%20us.html' });
        expect(previewLocation(workspace, 'index.html')).toEqual({ root: workspace, urlPath: '/' });
        expect(previewLocation(workspace, 'dist/index.html')).toEqual({ root: path.join(workspace, 'dist'), urlPath: '/' });
    });

    it('refuses anything that is not a page inside the workspace', () => {
        expect(previewLocation(workspace, '../other/index.html')).toBeUndefined();
        expect(previewLocation(workspace, 'js/game.js')).toBeUndefined();
    });
});

describe('the probe', () => {
    it('reports text that never becomes visible', () => {
        const html = '<script type="application/json" id="__fac_probe">{"layout":[],"hidden":"79% of the page text stays invisible"}</script>';
        expect(readProbe(html).hidden).toBe('79% of the page text stays invisible');
        expect(probeScript()).toContain('stays invisible');
    });

    it('is read back from the page it ran in', () => {
        const html = '<html><body><p>x</p></body><script type="application/json" id="__fac_probe">{"layout":["wide"],"result":"{\\"a\\":1}"}</script></html>';
        expect(readProbe(html)).toEqual({ layout: ['wide'], quality: [], scriptResult: '{"a":1}', scriptError: undefined });
        expect(readProbe('<html></html>')).toEqual({ layout: [], quality: [] });
        // The probe's own tag never shows up as page text.
        expect(readDom(html).text).toBe('x');
    });

    it('is added to a running app’s pages only for addresses on this computer', () => {
        expect(injectInto('<html><body><div id="root"></div></body></html>', 'run("</script>")')).toBe('<html><body><div id="root"></div><script>run("<\\/script>")</script></body></html>');
        expect(isLocalAddress('http://localhost:5173/')).toBe(true);
        expect(isLocalAddress('http://127.0.0.1:3000/dashboard')).toBe(true);
        expect(isLocalAddress('http://[::1]:4000')).toBe(true);
        expect(isLocalAddress('https://example.com/')).toBe(false);
        expect(isLocalAddress('http://localhost.example.com/')).toBe(false);
        expect(isLocalAddress('not a url')).toBe(false);
    });

    it('wraps the caller’s script so it can wait and return, with `page` to hand', () => {
        const probe = probeScript('return 1;', 'http://localhost:5173');
        expect(probe).toContain('await (async () => { const APP_ORIGIN = "http://localhost:5173";\nconst page = (() => {');
        expect(probe.indexOf('return 1;')).toBeGreaterThan(probe.indexOf('async waitFor('));
        expect(probeScript()).not.toContain('await (async () => {');
    });
});

// A real browser, when this computer has one: the check that matters most.
describe('checking a page its dev server builds', () => {
    it('points at the dev server instead of opening the file, which is always blank, and still opens a plain page', async () => {
        // As the real React client's index.html: checked as a file five times, blank each time.
        const base = await mkdtemp(path.join(tmpdir(), 'fac-vite-'));
        await writeFile(path.join(base, 'index.html'), '<!doctype html>\n<div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n');
        await writeFile(path.join(base, 'plain.html'), '<!doctype html><title>Plain</title><script type="module" src="js/app.js"></script>');
        const workspace = {
            root: base,
            resolve: (p: string) => path.resolve(base, p),
            relative: (p: string) => path.relative(base, p).replace(/\\/g, '/'),
            isInside: (p: string) => p.startsWith(base),
            stat: async () => ({ type: 'file' }),
            readFile: (p: string) => readFile(p, 'utf8'),
        };
        const tool = checkPageTool(new PagePreviews());
        const ctx = { workspace, signal: new AbortController().signal } as never;
        const refused = await tool.prepare({ path: 'index.html' }, ctx);
        expect(refused).toMatchObject({ isError: true });
        expect(JSON.stringify(refused)).toMatch(/always blank.*check its address with url instead, e\.g\. http:\/\/localhost:5173\//);
        expect('run' in (await tool.prepare({ path: 'plain.html' }, ctx))).toBe(true);
        await rm(base, { recursive: true, force: true });
    });
});

describe('scripts on one page, when they are spent (21 Nov: 90 checks used as a debugger)', () => {
    it('asks whether scripts are spent for that page, by its address without the trailing slash, and only for a script', async () => {
        const asked: string[] = [];
        const previews = { checkUrl: async () => report() } as unknown as PagePreviews;
        const tool = checkPageTool(previews, undefined, (target) => {
            asked.push(target);
            return target === 'http://localhost:8080' ? 'Not run: http://localhost:8080 has been checked with a script 5 times' : undefined;
        });
        const ctx = { workspace: {}, signal: new AbortController().signal } as never;
        // Spent: the page is checked plain instead, and the answer says the script was not run (28 Nov: refused outright,
        // the tuition app sent five more scripts in a row).
        const spent = await tool.prepare({ url: 'http://localhost:8080/', script: 'return 1;' }, ctx);
        expect('run' in spent).toBe(true);
        const plain = await (spent as { run: () => Promise<{ content: string }> }).run();
        expect(plain.content).toMatch(/^Your script was not run: http:\/\/localhost:8080 has been checked with a script 5 times/);
        expect(plain.content).toContain('The page as it loads, without a script:');
        expect('run' in (await tool.prepare({ url: 'http://localhost:8080/' }, ctx))).toBe(true);
        expect('run' in (await tool.prepare({ url: 'http://localhost:5173/', script: 'return 1;' }, ctx))).toBe(true);
        expect(asked).toEqual(['http://localhost:8080', 'http://localhost:5173']);
    });

    it('loads nothing when the app needs no look, and says why without failing', async () => {
        const tool = checkPageTool({} as PagePreviews, undefined, undefined, undefined, undefined, () => 'Not needed: these screens are tested and unchanged.');
        const ctx = { workspace: {}, signal: new AbortController().signal } as never;
        const answer = await tool.prepare({ url: 'http://localhost:8080/' }, ctx);
        expect(answer).toEqual({ content: 'Not needed: these screens are tested and unchanged.', summary: NOT_NEEDED });
    });

    it('refuses a spent script when the plain check already ran with nothing changed since', async () => {
        const previews = { checkUrl: async () => report() } as unknown as PagePreviews;
        const tool = checkPageTool(previews, (key) => !key.includes('return'), () => 'Not run: four browser scripts have failed in this task');
        const ctx = { workspace: {}, signal: new AbortController().signal } as never;
        expect(await tool.prepare({ url: 'http://localhost:8080/', script: 'return 1;' }, ctx)).toMatchObject({ isError: true, content: 'Not run: four browser scripts have failed in this task' });
    });
});

describe('a script that throws, with one made for the app in hand', () => {
    it('is handed the made one, in place of the hint to use browser, and only when a script threw', async () => {
        const asked: string[] = [];
        // Only the made script gets through; a guess throws the way a real run's did.
        const previews = {
            checkUrl: async (_url: string, _signal: AbortSignal, script?: string) =>
                report(script && script !== 'made' ? { scriptError: 'The address never became /\\/signin/' } : {}),
        } as unknown as PagePreviews;
        const tool = checkPageTool(previews, undefined, undefined, (script) => {
            asked.push(script);
            return 'add_resource made a script for this app. check_page with url http://localhost:5173/notes and script: made';
        });
        const ctx = { workspace: {}, signal: new AbortController().signal, offered: new Set(['browser']) } as never;
        const check = async (args: { url: string; script?: string }) => {
            const prepared = await tool.prepare(args, ctx);
            return 'run' in prepared ? prepared.run() : prepared;
        };
        const guessed = await check({ url: 'http://localhost:5173/', script: "await page.click('Sign in'); await page.waitForURL(/\\/signin/);" });
        expect(guessed).toMatchObject({ isError: true });
        expect(JSON.stringify(guessed)).toContain('check_page with url http://localhost:5173/notes and script: made');
        expect(JSON.stringify(guessed)).not.toContain('use browser instead');
        expect(await check({ url: 'http://localhost:5173/notes', script: 'made' })).toMatchObject({ isError: false });
        expect(await check({ url: 'http://localhost:5173/notes' })).toMatchObject({ isError: false });
        expect(asked).toEqual(["await page.click('Sign in'); await page.waitForURL(/\\/signin/);"]);
    });
});

describe('loading a real page', async () => {
    const browser = await findBrowser();
    let base: string;
    let server: StaticServer;

    beforeAll(async () => {
        base = await mkdtemp(path.join(tmpdir(), 'fac-check-'));
        await mkdir(path.join(base, 'js'), { recursive: true });
        await writeFile(path.join(base, 'good.html'), '<!doctype html><title>Good</title><div id="app"></div><script type="module" src="js/good.js"></script>');
        await writeFile(path.join(base, 'js', 'good.js'), "import { name } from './name.js';\nsetTimeout(() => { document.getElementById('app').textContent = `Hello ${name}`; }, 50);");
        await writeFile(path.join(base, 'js', 'name.js'), "export const name = 'board';");
        await writeFile(path.join(base, 'bad.html'), '<!doctype html><title>Bad</title><div id="app">Loading</div><script type="module" src="js/bad.js"></script>');
        await writeFile(path.join(base, 'js', 'bad.js'), 'const squares = undefined;\nObject.entries(squares);');
        await writeFile(
            path.join(base, 'counter.html'),
            '<!doctype html><title>Counter</title><button id="add">Add</button><output id="n">0</output><div id="board" style="width:300px;overflow:hidden"><div style="width:900px">a very wide row</div></div><div class="shots" style="width:400px;overflow-x:auto;scroll-snap-type:x mandatory;display:flex"><div style="flex:0 0 600px;scroll-snap-align:center">a swipe row of screenshots</div></div><div class="wrap" style="width:400px;overflow:auto"><div style="width:600px">wider than its box</div></div><div class="members-box" style="width:400px;overflow-x:auto"><table style="width:600px"><tr><td>a wide table, meant to scroll in its box</td></tr></table></div><pre style="width:200px;overflow:auto">a long line of code that is meant to scroll sideways inside its box</pre>' +
                "<script>let n = 0; document.getElementById('add').onclick = () => setTimeout(() => { document.getElementById('n').textContent = String(++n); }, 300);</script>",
        );
        // A sign-in page with Google's button, as Google draws it: a frame from accounts.google.com (here it never loads).
        await writeFile(path.join(base, 'google.html'), '<!doctype html><title>Sign in</title><form><input type="email"><input type="password"><button>Sign in</button></form><div><iframe src="https://accounts.google.com/gsi/button?client_id=x" title="Sign in with Google"></iframe></div>');
        // A bookings page with nothing booked yet: no Edit to press.
        await writeFile(path.join(base, 'bookings.html'), '<!doctype html><title>Bookings</title><h1>Today</h1><p>No bookings yet.</p><button>Add booking</button>');
        // An app's landing page: Sign in and Create account are links to other pages, and it has no fields at all.
        await writeFile(
            path.join(base, 'landing.html'),
            '<!doctype html><title>Expense Tracker</title><header><a href="/signin">Sign in</a> <a href="/signup">Create account</a></header><h1>Expense Tracker</h1><a href="/signup">Create your account</a>',
        );
        // Like a React form: it knows only what typing told it, so setting .value alone leaves it empty.
        await writeFile(
            path.join(base, 'trips.html'),
            '<!doctype html><title>Trips</title>' +
                '<form id="signin"><label>Email <input name="email" type="email"></label><label for="pw">Password</label><input id="pw" type="password"><button type="submit">Sign in</button><p id="msg"></p></form>' +
                // "Destination *" is a label not tied to its field, as in PackLight's real form.
                '<section id="app" hidden><h1>Your trips</h1><button id="new">New trip</button><div id="create" hidden><input placeholder="Trip name"><div><label>Destination *</label><input id="where"></div><input type="date" aria-label="Start date"><button id="save">Create</button></div><ul id="list"></ul></section>' +
                '<script>const state = {}; const bind = (el, key) => el.addEventListener("input", () => { state[key] = el.value; });' +
                'bind(document.querySelector("[name=email]"), "email"); bind(document.getElementById("pw"), "pw"); bind(document.querySelector("[placeholder=\'Trip name\']"), "name"); bind(document.getElementById("where"), "where"); bind(document.querySelector("[aria-label=\'Start date\']"), "start");' +
                'document.getElementById("signin").addEventListener("submit", (e) => { e.preventDefault(); if (!state.email || !state.pw) { msg.textContent = "Enter your email and password"; return; } setTimeout(() => { signin.hidden = true; app.hidden = false; }, 200); });' +
                'document.getElementById("new").onclick = () => { create.hidden = false; };' +
                'document.getElementById("save").onclick = () => { const li = document.createElement("li"); li.textContent = state.name + " to " + state.where + " from " + state.start; list.append(li); create.hidden = true; };</script>',
        );
        server = await startStaticServer(base);
    });

    afterAll(async () => {
        server?.close();
        await rm(base, { recursive: true, force: true });
    });

    it.skipIf(!browser)(
        'runs the scripts and reads the result',
        async () => {
            const report = await checkPage(browser!, `${server.origin}/good.html`);
            expect(report.errors).toEqual([]);
            expect(report.title).toBe('Good');
            // Set by a module, from an import, after a timer: all of it ran.
            expect(report.text).toBe('Hello board');
            expect(report.layout).toEqual([]);
        },
        60_000,
    );

    it.skipIf(!browser)(
        'finds what only breaks on a phone, text run off the screen, a title below the first screen, and quality gaps',
        async () => {
            await writeFile(
                path.join(base, 'hero.html'),
                '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Hero</title><style>body{margin:0;overflow-x:hidden;font:16px sans-serif} .name{font-size:120px;white-space:nowrap;margin:0} .tall{height:1200px}</style></head><body>' +
                    '<div class="tall"></div><h1 class="name">KORATALA</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="10" height="10"><button><svg width="10" height="10"></svg></button>' +
                    '<span aria-hidden="true" style="position:absolute;right:-200px;top:0;font-size:300px;pointer-events:none">P</span></body></html>',
            );
            const previews = new PagePreviews();
            const page = await previews.check(base, 'hero.html');
            previews.dispose();
            // 120px capitals fit a 1280px window, not a 390px phone; body overflow hidden hides it from the width check.
            expect(page!.layout.some((item) => item.includes('runs past the right edge'))).toBe(false);
            expect(page!.phoneLayout.some((item) => /h1\.name runs past the right edge of the screen \(\d+px in a 390px window\): "KORATALA"/.test(item))).toBe(true);
            expect(page!.layout.some((item) => /^The main heading \(h1\) starts 1200px down, below the first screen \(\d+px\)/.test(item))).toBe(true);
            // Only the phone run is 390px wide; the page itself clips sideways overflow, so it never "scrolls sideways".
            expect(page!.phoneLayout.some((item) => item.includes('below the first screen (844px)'))).toBe(true);
            expect(page!.layout.join(' ')).not.toContain('scrolls sideways');
            // The giant decorative letter is aria-hidden: never reported.
            expect([...page!.layout, ...page!.phoneLayout].join(' ')).not.toContain('span');
            expect(page!.quality).toEqual([
                'No meta description (the text search results show under the title).',
                'No lang attribute on <html>.',
                '1 image has no alt text.',
                '1 button or link has no name a screen reader can read (no text, aria-label or title).',
            ]);
            expect(pageProblem(page!, true)).toMatch(/^content does not fit: /);
            expect(describeReport('hero.html', page!)).toContain('Layout, on a phone (390px wide):');
        },
        90_000,
    );

    it.skipIf(!browser)(
        'finds a menu nothing can open, fields nobody styled and words run together (14 Dec, an upgraded shop app)',
        async () => {
            const head = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="x"><title>Desk</title>';
            const rows = '<p><span style="font-weight:600;font-size:16px">Gold bangle pair</span><span style="font-size:12px">Bangles</span></p>';
            const menu = '<aside class="sidebar"><nav><a href="/billing">Billing</a><a href="/inventory">Inventory</a></nav></aside>';
            // The sidebar slid away at every width, its button hidden on a desktop, as the agent wrote it.
            await writeFile(
                path.join(base, 'hidden-menu.html'),
                head + '<style>.sidebar{position:fixed;left:0;top:0;width:260px;transform:translateX(-100%)} @media (min-width:769px){.menu-btn{display:none} main{margin-left:260px}}</style></head><body>' +
                    menu + '<header><button class="menu-btn" aria-label="Open menu">=</button></header><main><h1>Billing</h1><input placeholder="Search items">' + rows + '</main></body></html>',
            );
            // The same drawer done right: shown on a desktop, a visible button on a phone, styled fields, spaced words.
            await writeFile(
                path.join(base, 'drawer.html'),
                head + '<style>.sidebar{position:fixed;left:0;top:0;width:200px;transform:translateX(-100%)} @media (min-width:769px){.sidebar{transform:none} .menu-btn{display:none} main{margin-left:200px}} input,button{border:1px solid #ccc} span+span{display:block}</style></head><body>' +
                    menu + '<header><button class="menu-btn" aria-label="Open menu">=</button></header><main><h1>Billing</h1><input placeholder="Search items">' + rows + '</main></body></html>',
            );
            const previews = new PagePreviews();
            const broken = await previews.check(base, 'hidden-menu.html');
            const fine = await previews.check(base, 'drawer.html');
            previews.dispose();
            const found = broken!.layout.join('\n');
            expect(found).toContain('The menu (Billing, Inventory) is off the screen at this width and nothing opens it');
            expect(found).toContain("1 field or button shows the browser's default look, first input");
            expect(found).toContain('Two pieces of text run together: "Gold bangle pairBangles"');
            // On a phone the button that opens it is there.
            expect(broken!.phoneLayout.join(' ')).not.toContain('nothing opens it');
            expect([...fine!.layout, ...fine!.phoneLayout]).toEqual([]);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'does not call a closed phone menu or smooth-scrolled reveals invisible',
        async () => {
            // The 0.6.4 portfolio run: smooth scrolling, a fixed menu hidden until opened, and reveals that wait to be seen.
            // The check called it "71% of the page text stays invisible" and the agent spent 15 steps fixing nothing.
            const sections = Array.from({ length: 5 }, (_, i) => `<section class="reveal" style="min-height:100vh"><h2>Section ${i}</h2><p>${'Real words people should read here. '.repeat(8)}</p></section>`).join('');
            await writeFile(
                path.join(base, 'menu.html'),
                '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Menu</title><style>html{scroll-behavior:smooth} .will-reveal .reveal{opacity:0;transition:opacity .4s} .will-reveal .reveal.visible{opacity:1} .menu{position:fixed;inset:0;opacity:0;visibility:hidden}</style></head><body>' +
                    '<div class="menu" role="dialog" aria-label="Menu"><a href="#a">About the work and the person</a><a href="#b">Experience and every role</a><a href="#c">Contact and all the links</a></div>' +
                    sections +
                    "<script>document.documentElement.classList.add('will-reveal'); const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target); } }), { threshold: 0.1 }); document.querySelectorAll('.reveal').forEach((el) => io.observe(el));</script></body></html>",
            );
            const previews = new PagePreviews();
            const page = await previews.check(base, 'menu.html', undefined, "return document.querySelectorAll('.visible').length;");
            previews.dispose();
            expect(page!.errors).toEqual([]);
            // Every section was revealed while the check scrolled through it.
            expect(page!.scriptResult).toBe('5');
        },
        90_000,
    );

    it.skipIf(!browser)(
        'names the stylesheet rule that keeps the text invisible, so one edit fixes it',
        async () => {
            // The 0.6.8 release check's landing page: its own style.css set [data-k-reveal].animate to opacity 0, no script
            // ever took it off, and the agent, told only "starting at div.wrap", edited the wrong rules until its time ran out.
            const sections = Array.from({ length: 4 }, (_, i) => `<section data-k-reveal class="animate"><h2>Bakes ${i}</h2><p>${'Sourdough, baked every morning in Pune. '.repeat(8)}</p></section>`).join('');
            await mkdir(path.join(base, 'hidden-site', 'css'), { recursive: true });
            await writeFile(path.join(base, 'hidden-site', 'css', 'style.css'), '@media (min-width: 1px) { [data-k-reveal].animate { opacity: 0; transform: translateY(20px); } }');
            await writeFile(
                path.join(base, 'hidden-site', 'index.html'),
                '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Crumb</title><meta name="description" content="x"><link rel="stylesheet" href="css/style.css"></head><body><div class="wrap">' +
                    sections +
                    '</div></body></html>',
            );
            const previews = new PagePreviews();
            const page = await previews.check(base, 'hidden-site/index.html');
            previews.dispose();
            expect(page!.errors[0]).toMatch(/stays invisible .* hidden by css\/style\.css: \[data-k-reveal\]\.animate \{ opacity: 0 \}\. .*\(change or remove that rule\)\.$/);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'finds text drawn in the colour behind it, and leaves words on photos, gradients and dark sections alone',
        async () => {
            // 17 Dec café QR menu: every dish name in the page colour (text-paper on a paper card) and the chosen tab dark on
            // the dark header. The check said "no errors" and the build was handed over unreadable.
            const head = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Menu</title><meta name="description" content="x"><style>';
            const dishes = ['Filter Kaapi', 'Strong Filter Kaapi', 'Masala Chai', 'Ginger Tea', 'Lemon Tea']
                .map((dish) => `<article class="card"><h3 class="font-medium text-paper">${dish}</h3><p>Traditional South Indian coffee, ₹30</p><button>Add</button></article>`)
                .join('');
            await writeFile(
                path.join(base, 'unreadable.html'),
                head +
                    'body{margin:0;background:#fbf8f4;color:#2d2621;font:16px sans-serif} header{background:#3b302a;padding:16px} header h1{color:#fff;margin:0} .tab{background:transparent;border:0;color:#c9bfb5} .tab.on{color:#3a2f28} .card{background:#f0ebe5;margin:12px;padding:12px;border-radius:12px} .text-paper{color:#fbf8f4}' +
                    '</style></head><body><header><h1>Filter Kaapi House</h1><button class="tab on">Coffee &amp; Tea</button><button class="tab">Tiffin</button></header><main>' +
                    dishes +
                    '</main></body></html>',
            );
            // A 1x1 grey picture, so the hero has a real image under its white words.
            const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==';
            await writeFile(
                path.join(base, 'readable.html'),
                head +
                    'body{margin:0;background:#fff;color:#1a1a1a;font:16px sans-serif} .hero{position:relative;height:300px} .hero img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover} .hero h1{position:relative;color:#fff;margin:0;padding:40px}' +
                    ' .dark{background:#111;color:#eee;padding:20px} .grad{background:linear-gradient(90deg,#fff,#f4f4f4);color:#fff;border:0;padding:10px} .shine{background:linear-gradient(90deg,#f60,#c0f);-webkit-background-clip:text;background-clip:text;color:transparent}' +
                    ' .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)} .num{font-size:120px;color:#f6f6f6;margin:0} button:disabled{color:#eee;background:#fff;border:0}' +
                    ' .bar{position:fixed;top:0;left:0;right:0;color:#141414;padding:8px;z-index:5} .bar a{color:inherit}' +
                    // A fixed bar over a dark section: its page scrolls under it and it recolours itself, so it is not judged.
                    '</style></head><body><header class="bar"><a href="#">Filter Kaapi House</a></header><section class="dark"><h2>Open 7 am to 10 pm</h2><p>Mylapore, Chennai</p></section>' +
                    `<section class="hero"><img src="${pixel}" alt="The café"><h1>Fresh kaapi, every morning</h1></section><p class="num">01</p><button class="grad">Order now on WhatsApp</button>` +
                    '<h2 class="shine">Made in brass filters</h2><span class="sr-only">Skip to the menu</span><button disabled>Sold out today</button></body></html>',
            );
            const previews = new PagePreviews();
            const broken = await previews.check(base, 'unreadable.html');
            const fine = await previews.check(base, 'readable.html');
            previews.dispose();
            const found = broken!.errors.find((error) => error.startsWith('Text nobody can read'));
            expect(found).toContain('Text nobody can read: "Coffee & Tea" (button.tab) is rgb(58, 47, 40) on rgb(59, 48, 42), 1.0 to 1, and 5 more like it ("Filter Kaapi", "Strong Filter Kaapi", "Masala Chai", …)');
            expect(fine!.errors.filter((error) => error.startsWith('Text nobody can read'))).toEqual([]);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'says when a page scrolls itself away from its top as it opens, and which line does it',
        async () => {
            // 17 Dec EMI page: its sum ran on load and ended with "scroll to the results", so a visitor landed 694 px down
            // and every screenshot was blank. A field focused at the top of a page, which moves nothing, is fine.
            const head = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>EMI</title><meta name="description" content="x"><style>html{scroll-behavior:smooth} body{margin:0;font:16px sans-serif} .hero{min-height:100vh;padding:40px}</style></head><body>';
            await writeFile(
                path.join(base, 'jumps.html'),
                head +
                    '<section class="hero"><h1>Home loan EMI</h1><p>Work out your monthly payment.</p></section><form id="f"><label>Amount <input id="amt" value="1000000"></label><button>Calculate</button></form><section id="results" style="min-height:100vh"><h2>Results</h2><p id="emi"></p></section>' +
                    "<script>\nfunction work(event) {\n  if (event) event.preventDefault();\n  document.getElementById('emi').textContent = '8,678 a month';\n  document.getElementById('results').scrollIntoView({ behavior: 'smooth' });\n}\ndocument.getElementById('f').addEventListener('submit', work);\ndocument.addEventListener('DOMContentLoaded', () => work());\n</script></body></html>",
            );
            await writeFile(
                path.join(base, 'stays.html'),
                head + '<section class="hero"><h1>Search the menu</h1><input id="q" placeholder="Search"></section><section style="min-height:100vh"><h2>Coffee</h2></section><script>document.getElementById("q").focus();</script></body></html>',
            );
            const previews = new PagePreviews();
            const jumps = await previews.check(base, 'jumps.html');
            const stays = await previews.check(base, 'stays.html');
            previews.dispose();
            expect(jumps!.errors.join('\n')).toMatch(/The page scrolls itself about \d+ px down as it opens, before anyone touches it, so a visitor lands past its top: scrollIntoView \(work in jumps\.html near line \d+\)\. Scroll or move the focus only after/);
            expect(stays!.errors.filter((error) => error.includes('scrolls itself'))).toEqual([]);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'says so when the page moves itself to an address with no file (a redirect by window.location, 14 Dec)',
        async () => {
            await writeFile(
                path.join(base, 'redirects.html'),
                '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="x"><title>Desk</title></head><body><h1>Desk</h1><script>window.location.href = "/billing";</script></body></html>',
            );
            const previews = new PagePreviews();
            const report = await previews.check(base, 'redirects.html');
            const fine = await previews.check(base, 'good.html');
            previews.dispose();
            expect(report!.errors.join('\n')).toMatch(/sends the browser to \/billing, where there is no file/);
            expect(fine!.errors).toEqual([]);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'finds spacing classes a reset outside every layer cancels, as Tailwind 4 builds them',
        async () => {
            // The 0.6.5 portfolio: Tailwind's utilities live in a layer, and "* { margin: 0; padding: 0 }" outside it beat them all.
            const page = (reset: string) =>
                '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cards</title><meta name="description" content="x"><style>' +
                '@layer theme, base, components, utilities; @layer utilities { .p-6 { padding: 1.5rem } .mb-4 { margin-bottom: 1rem } .px-3 { padding-left: .75rem; padding-right: .75rem } .mt-8 { margin-top: 2rem } @media (min-width: 768px) { .md\\:p-0 { padding: 0 } } }' +
                `${reset}</style></head><body><h1>Work</h1><article class="p-6"><h2 class="mb-4">Nexus</h2><span class="px-3">React</span><p class="mt-8">A real project.</p></article><div class="p-6 md:p-0">Wide at desktop</div></body></html>`;
            await writeFile(path.join(base, 'cancelled.html'), page('*, *::before, *::after { margin: 0; padding: 0; }'));
            await writeFile(path.join(base, 'layered.html'), page('@layer base { *, *::before, *::after { margin: 0; padding: 0; } }'));
            const previews = new PagePreviews();
            const cancelled = await previews.check(base, 'cancelled.html');
            const layered = await previews.check(base, 'layered.html');
            previews.dispose();
            // "p-6 md:p-0" reads 0 at a desktop width on purpose, so it is not counted.
            expect(cancelled!.errors[0]).toMatch(/^Spacing classes do nothing: 4 of 4 uses \(p-6, mb-4, px-3, mt-8\) compute to 0/);
            expect(pageProblem(cancelled!)).toMatch(/^1 error: Spacing classes do nothing/);
            expect(layered!.errors).toEqual([]);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'finds icons printed as code and a card that cuts its title off, as a real portfolio had them',
        async () => {
            const icon = '&lt;svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"&gt;&lt;path d="M20.4 20.4h-3.5v-5.5"/&gt;&lt;/svg&gt;';
            await writeFile(
                path.join(base, 'icons.html'),
                '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Icons</title><meta name="description" content="x"></head><body><h1>Contact</h1>' +
                    `<div class="social"><a href="#">${icon}</a></div>` +
                    '<article class="card" style="height:90px;overflow:hidden;display:flex;align-items:center;justify-content:center"><h3 style="font-size:64px;line-height:1;margin:0;width:300px">[PROJECT NAME 1]</h3></article>' +
                    '<p class="clamp" style="height:48px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">' + 'A long description that is clamped on purpose. '.repeat(10) + '</p>' +
                    '<pre>&lt;svg viewBox="0 0 24 24"&gt; in a code sample is fine</pre></body></html>',
            );
            const previews = new PagePreviews();
            const page = await previews.check(base, 'icons.html');
            previews.dispose();
            expect(page!.errors[0]).toMatch(/^Code shows as text on the page, in a: "<svg width="20" height="20" viewBox=/);
            expect(page!.layout.some((item) => /^article\.card cuts off text at its top or bottom \(\d+px of content in 90px\): "\[PROJECT NAME 1\]"/.test(item))).toBe(true);
            // A clamped paragraph means to hide its overflow.
            expect(page!.layout.join(' ')).not.toContain('p.clamp');
        },
        90_000,
    );

    it.skipIf(!browser)(
        'runs the plain-page kit: every piece switches on, the form checks itself, and without the script it all still shows',
        async () => {
            const site = path.join(base, 'kit-site');
            await mkdir(path.join(site, 'css'), { recursive: true });
            await mkdir(path.join(site, 'js'), { recursive: true });
            for (const [file, content] of Object.entries(KIT_STATIC)) {await writeFile(path.join(site, file), content);}
            const filler = '<section style="min-height:90vh"><p>' + 'A plain paragraph of real words for the page. '.repeat(10) + '</p></section>';
            const body =
                '<header class="k-site-nav k-site-nav-bar"><a class="k-site-brand" href="#top">Studio</a><nav class="k-site-links" aria-label="Main"><a href="#work">Work</a><a href="#contact">Contact</a></nav><a class="k-site-cta" href="#contact">Start</a></header>' +
                '<main id="top"><section data-nav="light"><h1 data-k-lines><span>Built to</span><span><em>outlast.</em></span></h1><p data-k-reveal="120">A small studio for brands that last.</p></section>' +
                filler +
                '<section id="work"><ul data-k-stagger="90"><li>Identity systems for founders</li><li>Websites that are used daily</li><li>Launches with one clear story</li></ul>' +
                '<figure class="k-frame"><div class="k-frame-clip" style="aspect-ratio:4/3"><div class="k-frame-fallback" data-tone="ink" role="img" aria-label="A place for a photo"><div class="k-grain"></div></div></div></figure></section>' +
                filler +
                '<ol class="k-timeline k-timeline-alternate"><li class="k-step"><span class="k-step-node">01</span><div class="k-step-card"><span class="k-step-meta">Week 1</span><h3 class="k-step-title">Listen to the brief</h3><div class="k-step-text">Interviews and the brief in one sentence.</div></div></li><li class="k-step highlight"><span class="k-step-node">02</span><div class="k-step-card"><span class="k-step-meta">Launch</span><h3 class="k-step-title">Ship the work</h3><div class="k-step-text">Handover and a month of fixes.</div></div></li></ol>' +
                filler +
                '<section id="contact"><form class="k-form k-form-line" data-k-enquiry data-success="Brief received.|We reply within two days."><div class="k-field k-field-line"><input id="f-name" name="name" required placeholder=" "><label for="f-name">Name</label></div><div class="k-field k-field-line"><input id="f-email" name="email" type="email" required placeholder=" "><label for="f-email">Email</label></div><button class="k-form-submit" type="submit">Send</button></form></section></main>';
            const page = (script: boolean) =>
                `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kit</title><meta name="description" content="Kit test"><link rel="stylesheet" href="css/kit.css">${script ? '<script src="js/kit.js" defer></script>' : ''}<style>html{scroll-behavior:smooth} body{margin:0;overflow-x:clip}</style></head><body>${body}</body></html>`;
            await writeFile(path.join(site, 'index.html'), page(true));
            await writeFile(path.join(site, 'bare.html'), page(false));
            const previews = new PagePreviews();
            const script = `
                const before = document.querySelectorAll('.k-field-error').length;
                document.querySelector('.k-form-submit').click();
                const refused = document.querySelectorAll('.k-field-error').length;
                document.getElementById('f-name').value = 'Ana';
                document.getElementById('f-email').value = 'ana@studio.test';
                document.querySelector('.k-form-submit').click();
                return {
                    lines: document.querySelectorAll('h1 .k-line').length,
                    revealed: [...document.querySelectorAll('[data-k-reveal], [data-k-stagger] > *')].every((el) => el.classList.contains('is-in')),
                    steps: [...document.querySelectorAll('.k-step')].every((el) => el.classList.contains('is-in')),
                    frame: document.querySelector('.k-frame-clip').classList.contains('is-in'),
                    menu: !!document.querySelector('.k-site-menu'),
                    errorsBefore: before,
                    refused,
                    thanked: document.querySelector('.k-form-success strong')?.textContent,
                };`;
            const report = await previews.check(base, 'kit-site/index.html', undefined, script);
            const bare = await previews.check(base, 'kit-site/bare.html');
            previews.dispose();
            expect(report!.errors).toEqual([]);
            expect(JSON.parse(report!.scriptResult!)).toEqual({ lines: 2, revealed: true, steps: true, frame: true, menu: true, errorsBefore: 0, refused: 2, thanked: 'Brief received.' });
            // Without kit.js nothing is hidden: no reveal waits for a script that never comes.
            expect(bare!.errors).toEqual([]);
            expect(bare!.text).toContain('Listen to the brief');
        },
        120_000,
    );

    it.skipIf(!browser)(
        'says when rewritten markup lost its styles or a headline breaks a word, and the kit keeps the words whole',
        async () => {
            // A real bakery page: the hero rewritten as div.hero-copy with a poster-sized headline in half the width.
            const site = path.join(base, 'bakery');
            await mkdir(path.join(site, 'css'), { recursive: true });
            await mkdir(path.join(site, 'js'), { recursive: true });
            for (const [file, content] of Object.entries(KIT_STATIC)) {await writeFile(path.join(site, file), content);}
            const page = (kit: boolean) =>
                '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bakery</title><meta name="description" content="Bread"><link rel="stylesheet" href="css/kit.css">' +
                '<style>body{margin:0;font:16px sans-serif} .wrap{width:1000px;margin:auto;display:grid;grid-template-columns:420px 1fr} .btn{padding:12px} .stat{display:grid} .display{font-size:150px;line-height:.9;margin:0;overflow-wrap:break-word}</style>' +
                `${kit ? '<script src="js/kit.js" defer></script>' : ''}</head><body><section class="wrap"><div class="hero-copy"><h1 class="display">Sourdough, pastries &amp; coffee</h1><a class="btn btn-outline" href="#menu">Menu</a></div><div class="hero-visual">The shop</div></section>` +
                '<div class="stat"><span class="stat-value">18</span><span class="stat-label">Hours of rising</span></div></body></html>';
            await writeFile(path.join(site, 'plain.html'), page(false));
            await writeFile(path.join(site, 'kit.html'), page(true));
            const previews = new PagePreviews();
            const plain = await previews.check(base, 'bakery/plain.html');
            const kit = await previews.check(base, 'bakery/kit.html', undefined, "return parseFloat(getComputedStyle(document.querySelector('h1')).fontSize);");
            previews.dispose();
            // btn-outline beside btn and stat-value beside stat count too: variants of a class that has rules.
            expect(plain!.layout).toContain('No stylesheet has a rule for the classes hero-copy, btn-outline, hero-visual, stat-value, stat-label (on 5 elements), so those parts show unstyled. Use the classes the stylesheets already style (a designed section keeps its own), or write rules for these.');
            expect(plain!.layout.some((item) => /^h1\.display breaks the word "Sourdough," across two lines \(150px text in a 420px column\)/.test(item))).toBe(true);
            // Said once: the phone run has the same classes.
            expect(plain!.phoneLayout.join(' ')).not.toContain('No stylesheet has a rule');
            // The kit sets the headline smaller until every word fits on its line.
            expect(Number(kit!.scriptResult)).toBeLessThan(150);
            expect(kit!.layout.join(' ')).not.toContain('breaks the word');
        },
        90_000,
    );

    it.skipIf(!browser)(
        'will not let a designed page go out with the starter’s stand-ins or an empty photo frame',
        async () => {
            const page = (filled: boolean) =>
                '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Clinic</title><meta name="description" content="Care"></head><body>' +
                `<section class="info-strip"><p class="v">${filled ? '<span data-fill="phone">020 7946 0000</span>' : '<span data-fill="phone">The phone number</span>'}</p><p class="v"><span data-fill="hours">${filled ? 'Mon–Fri 8:00–18:00' : 'Days and opening times'}</span></p></section>` +
                `<div class="stat"><b><span data-fill="a real figure">${filled ? '15' : '—'}</span></b><span>Years caring</span></div>` +
                (filled ? '<div class="ph"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="The reception" width="10" height="10"></div>' : '<div class="ph" data-photo="the reception" style="height:40px"><span class="ph-note">Photo: the reception</span></div>') +
                '</body></html>';
            await writeFile(path.join(base, 'stand-ins.html'), page(false));
            await writeFile(path.join(base, 'filled.html'), page(true));
            const previews = new PagePreviews();
            const before = await previews.check(base, 'stand-ins.html');
            const after = await previews.check(base, 'filled.html');
            previews.dispose();
            expect(before!.errors).toContain(
                'Starter words are still on the page where the owner\'s own belong (3): "The phone number", "Days and opening times", "—". Put in what the user gave, or remove those elements: never invent a price, an address, a name or a quote. 1 photo frame still shows "Photo: …" instead of a photo (the elements marked data-photo): get one with find_image for each note and put the <img> in its frame, or remove the frame.',
            );
            expect(after!.errors).toEqual([]);
        },
        90_000,
    );

    it.skipIf(!browser)(
        'checks a running app through the proxy, layout and quality included, and the app sees its own address',
        async () => {
            const hosts: string[] = [];
            const app = http.createServer((request, response) => {
                hosts.push(String(request.headers.host));
                if (request.url === '/main.js') {
                    response.writeHead(200, { 'content-type': 'text/javascript' });
                    response.end("document.getElementById('root').innerHTML = '<h1>Gym Tracker</h1><div style=\"width:2000px\">wide</div>';");
                    return;
                }
                response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': '200' });
                response.end('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><title>Gym</title></head><body><div id="root"></div><script src="/main.js"></script></body></html>'.padEnd(200));
            });
            await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve));
            const port = (app.address() as { port: number }).port;
            const previews = new PagePreviews();
            const page = await previews.checkUrl(`http://localhost:${port}/`, undefined, "return document.querySelector('h1').textContent;");
            app.close();
            expect(page!.errors).toEqual([]);
            expect(page!.scriptResult).toBe('"Gym Tracker"');
            expect(page!.layout[0]).toMatch(/^The page is wider than the window \(\d+px of content in \d+px\), so it scrolls sideways\.$/);
            expect(page!.quality).toEqual(['No meta description (the text search results show under the title).']);
            expect(new Set(hosts)).toEqual(new Set([`localhost:${port}`]));
        },
        90_000,
    );

    it.skipIf(!browser)(
        'acts on the page like a user and reports what happened',
        async () => {
            const previews = new PagePreviews();
            const script = "document.getElementById('add').click(); document.getElementById('add').click(); await new Promise((r) => setTimeout(r, 1000)); return { count: document.getElementById('n').textContent, tag: '</script>' };";
            const page = await previews.check(base, 'counter.html', undefined, script);
            expect(page?.errors).toEqual([]);
            // Two clicks, each landing after a timer: the page really ran.
            expect(JSON.parse(page!.scriptResult!)).toEqual({ count: '2', tag: '</script>' });
            // Code is meant to scroll; a layout box is not.
            expect(page!.layout).toEqual([
                'div#board cuts off its content: 900px wide inside 300px.',
                'div.wrap scrolls sideways: its content is 600px wide inside 400px.',
                'There is no <meta name="viewport" content="width=device-width, initial-scale=1">, so phones show the desktop layout shrunk to fit.',
            ]);
            const failed = await previews.check(base, 'counter.html', undefined, "document.getElementById('missing').click();");
            expect(failed?.scriptError).toMatch(/null/);
            // The page a person previews is served without the probe.
            const url = await previews.urlFor(base, 'counter.html');
            expect(await (await fetch(url!)).text()).not.toContain('__fac_probe');
            previews.dispose();
        },
        90_000,
    );

    it.skipIf(!browser)(
        'signs in and uses the main feature through `page`, by what the page shows',
        async () => {
            const previews = new PagePreviews();
            const script =
                "await page.fill('Email', 'demo@example.com'); await page.fill('Password', 'Demo-pass-123'); await page.click('Sign in'); await page.waitFor('Your trips');" +
                " await page.click('New trip'); await page.fill('Trip name', 'Goa'); await page.fill('Destination', 'Panaji'); await page.fill('Start date', '2026-12-01'); await page.click('Create'); await page.waitFor('Goa'); return page.text();";
            const used = await previews.check(base, 'trips.html', undefined, script);
            expect(used?.scriptError).toBeUndefined();
            expect(JSON.parse(used!.scriptResult!)).toContain('Goa to Panaji from 2026-12-01');
            // What is not there is said with what is.
            const missing = await previews.check(base, 'trips.html', undefined, "await page.click('Log out');");
            expect(missing?.scriptError).toBe('Nothing to click called "Log out". Buttons and links on the page: Sign in.');
            // On an empty list it says to make an item first (22 Nov: Edit and Cancel pressed on an empty list, four times).
            const none = await previews.check(base, 'bookings.html', undefined, "await page.click('Edit');");
            expect(none?.scriptError).toBe('Nothing to click called "Edit". Buttons and links on the page: Add booking. The page says "no bookings yet": make one first in this script (fill the form and press its button), then press it.');
            // The way a well-known test library writes a target is understood too.
            for (const target of ["button:has-text('Sign in')", 'button:has-text("Sign in")', 'text=Sign in', "text='Sign in'"]) {
                const said = await previews.check(base, 'trips.html', undefined, `await page.click(${JSON.stringify(target)});`);
                expect(said?.scriptError).toBeUndefined();
            }
            // Playwright's locators, as models write them from habit (release check 4: "page.getByRole is not available").
            const located = await previews.check(
                base,
                'trips.html',
                undefined,
                "await page.getByLabel('Email').fill('demo@example.com'); await page.getByLabel('Password').fill('Demo-pass-123');" +
                    " await page.getByRole('button', { name: 'Sign in' }).click(); await page.getByText('Your trips').waitFor();" +
                    " await page.locator('text=New trip').click(); await page.getByPlaceholder('Trip name').fill('Goa'); await page.getByLabel('Destination').fill('Panaji');" +
                    " await page.getByLabel('Start date').fill('2026-12-01'); await page.getByRole('button', { name: 'Create' }).first().click();" +
                    " return { trips: await page.getByText('Goa to Panaji').count(), title: await page.getByRole('heading').first().textContent() };",
            );
            expect(located?.scriptError).toBeUndefined();
            expect(JSON.parse(located!.scriptResult!).trips).toBe(1);
            const noField = await previews.check(base, 'trips.html', undefined, "await page.fill('Phone', '1');");
            expect(noField?.scriptError).toBe('No field "Phone". Fields on the page: Email, Password.');
            // A form that opens on a button is named (15 Dec: "Pet name" filled before "Add booking" was pressed).
            await writeFile(path.join(base, 'filter.html'), '<!doctype html><title>Today</title><label>Search<input></label><button>Add booking</button>');
            const closed = await previews.check(base, 'filter.html', undefined, "await page.fill('Pet name', 'Buddy');");
            expect(closed?.scriptError).toBe('No field "Pet name". Fields on the page: Search. If its form is not open yet, click "Add booking" first.');
            // Google's button found on the sign-in page.
            const google = await previews.check(base, 'google.html', undefined, googleButtonScript());
            expect(JSON.parse(google!.scriptResult!)).toEqual({ stage: 'button', path: '/google.html' });
            // Filling a form on a page that has none says where the form is (release check 11 filled "Email" on the landing page).
            const landing = await previews.check(base, 'landing.html', undefined, "await page.fill('Email', 'a@b.co');");
            expect(landing?.scriptError).toBe(
                'No field "Email": this page has no fields at all. The form is on another page: "Sign in" (/signin), "Create account" (/signup), "Create your account" (/signup). Click one first, or check that page instead.',
            );
            previews.dispose();
        },
        90_000,
    );

    it.skipIf(!browser)(
        'takes the Playwright names models write, and says what it has for the rest',
        async () => {
            const previews = new PagePreviews();
            // page.waitForSelector, page.waitForURL and page.waitForTimeout each threw "is not a function" in a real task.
            const script =
                "await page.type('Email', 'demo@example.com'); await page.fill('Password', 'Demo-pass-123'); await page.press('Enter'); await page.waitForSelector('Your trips', { timeout: 3000 });" +
                " await page.waitForTimeout(50); await page.click('New trip'); await page.waitForSelector('#save'); await page.goto('/trips?x=1'); await page.waitForURL('**/trips?x=1'); return page.url();";
            const used = await previews.check(base, 'trips.html', undefined, script);
            expect(used?.scriptError).toBeUndefined();
            expect(JSON.parse(used!.scriptResult!)).toMatch(/\/trips\?x=1$/);
            const unknown = await previews.check(base, 'trips.html', undefined, "await page.dragAndDrop('#a', '#b');");
            expect(unknown?.scriptError).toMatch(/^page\.dragAndDrop is not available in this check\. page has: sleep, text, url, fill, click, waitFor, goto, press, type, check, selectOption, waitForTimeout, waitForSelector, waitForURL, goBack, keyboard, getByRole, getByText, getByLabel, getByPlaceholder, getByTestId, locator/);
            // A phone width asked for is not a failed check: both widths are measured without it.
            const width = await previews.check(base, 'trips.html', undefined, "return page.setViewportSize({ width: 390, height: 800 });");
            expect(width?.scriptError).toBeUndefined();
            expect(width?.scriptResult).toContain('Both widths');
            // The script runs in the loaded page, so these work as written.
            const asked = await previews.check(base, 'trips.html', undefined, "await page.waitForLoadState('networkidle'); const box = await page.locator('body').boundingBox(); return [await page.evaluate((n) => n + document.querySelectorAll('body').length, 1), box.width > 0];");
            expect(asked?.scriptError).toBeUndefined();
            expect(JSON.parse(asked!.scriptResult!)).toEqual([2, true]);
            // A locator that finds nothing names what is there.
            const absent = await previews.check(base, 'trips.html', undefined, "await page.locator('#nothing-here').click();");
            expect(absent?.scriptError).toMatch(/^Nothing on the page is "#nothing-here"\. Buttons and links on the page: Sign in/);
            previews.dispose();
        },
        90_000,
    );

    it.skipIf(!browser)(
        'clicks the form’s own button over a header link of the same name, and speaks of the app’s address',
        async () => {
            // The user's habit tracker: "Sign in" in the header (a link to this page) came first, and the form never sent.
            await writeFile(
                path.join(base, 'login.html'),
                '<!doctype html><title>Habit Tracker</title><nav><a href="login.html">Sign in</a> <a href="#">Create account</a></nav><h1>Sign in</h1>' +
                    '<form id="f"><label>Email <input name="email" type="email"></label><label>Password <input name="password" type="password"></label><button type="submit">Sign in</button></form>' +
                    '<script>f.addEventListener("submit", (e) => { e.preventDefault(); history.pushState({}, "", "/dashboard"); document.body.innerHTML = "<h1>Habits</h1>"; });</script>',
            );
            const previews = new PagePreviews();
            const script = "await page.fill('Email', 'demo@example.com'); await page.fill('Password', 'Demo-pass-123'); await page.click('Sign in'); await page.waitFor('Habits'); await page.waitForURL(`${APP}/dashboard`); return page.url();";
            const report = await previews.checkUrl(`${server.origin}/login.html`, undefined, script.replace('${APP}', server.origin));
            expect(report?.scriptError).toBeUndefined();
            // Loaded through the check's own helper on another port, it still names the app's address.
            expect(JSON.parse(report!.scriptResult!)).toBe(`${server.origin}/dashboard`);
            previews.dispose();
        },
        90_000,
    );

    it.skipIf(!browser)(
        'counts an app’s error screen as an error, with the component and line it names',
        async () => {
            // React Router draws its default error page as plain text: PackLight's crash on items.reduce read as "no errors".
            await writeFile(
                path.join(base, 'crash.html'),
                '<!doctype html><title>client</title><h2>Unexpected Application Error!</h2><h3 style="font-style:italic">items.reduce is not a function</h3>' +
                    '<pre>TypeError: items.reduce is not a function\n    at PackingWorkspace (http://localhost:5173/src/pages/PackingWorkspace.tsx:126:29)\n    at Object.react_stack_bottom_frame (http://localhost:5173/node_modules/.vite/deps/react-dom_client.js?v=e8405625:14139:12)</pre>',
            );
            await writeFile(path.join(base, 'missing.html'), '<!doctype html><title>client</title><h2>Unexpected Application Error!</h2><h3>404 Not Found</h3><p>Hey developer</p>');
            const previews = new PagePreviews();
            const crash = await previews.check(base, 'crash.html');
            expect(crash?.errors).toEqual([
                'The app crashed while drawing this screen, so React Router shows its error page instead: "items.reduce is not a function", in PackingWorkspace at src/pages/PackingWorkspace.tsx:126. Fix the cause (often data in another shape than the code expects), then check this screen again.',
            ]);
            const missing = await previews.check(base, 'missing.html');
            expect(missing?.errors).toEqual(['The app shows its 404 error page at /missing.html: no route of the app matches this address. Open one of the routes it defines.']);
            previews.dispose();
        },
        90_000,
    );

    it.skipIf(!browser)(
        'reports a crash with its file and line',
        async () => {
            const report = await checkPage(browser!, `${server.origin}/bad.html`);
            expect(report.errors).toHaveLength(1);
            expect(report.errors[0]).toMatch(/^Uncaught TypeError: .*\(js\/bad\.js:2\)$/);
            expect(report.text).toBe('Loading');
        },
        60_000,
    );
});
