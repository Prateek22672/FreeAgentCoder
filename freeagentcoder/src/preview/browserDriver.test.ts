import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserDriver, browserTool, MAX_LOCAL_USES_WITHOUT_EDIT, pageText, whatChanged } from './browserDriver';
import { findBrowser } from './checkPage';

const APP = `<!doctype html><title>Notes</title><body>
<h1>My notes</h1>
<p id="count">0 notes</p>
<form onsubmit="event.preventDefault(); add()"><label for="n">New note</label><input id="n"><button>Add note</button></form>
<ul id="list"></ul>
<button onclick="throw new Error('save is broken')">Save</button>
<button onclick="fetch('/api/fail')">Sync</button>
<button onclick="window.deleted = true; document.getElementById('count').textContent = 'deleted'">Delete all</button>
<div style="position:relative;height:50px"><button style="position:absolute;inset:0">Under a sheet</button><div style="position:absolute;inset:0;background:#fff">A sheet</div></div>
<a href="/about">About</a>
<a href="/about" target="_blank">About in a tab</a>
<input type="password" id="p" placeholder="Password">
<script>
function add() {
  const input = document.getElementById('n');
  const li = document.createElement('li');
  li.textContent = input.value;
  document.getElementById('list').append(li);
  document.getElementById('count').textContent = document.getElementById('list').children.length + ' notes';
  input.value = '';
}
</script></body>`;

describe('what the agent is told', () => {
    const page = (lines: string[], url = 'http://a/') => ({ title: 't', url, lines });

    it('says only what changed, so a long walk stays cheap', () => {
        const before = page(['# Notes', '0 notes', '[r1] button "Add"', 'a', 'b', 'c', 'd', 'e']);
        const after = page(['# Notes', '1 notes', '[r1] button "Add"', 'a', 'b', 'c', 'd', 'e']);
        expect(whatChanged(before, after)).toBe('+ 1 notes\n- 0 notes');
        expect(whatChanged(before, before)).toBe('Nothing on the page changed.');
    });

    it('gives the whole page on the first look, on a new address, and when most of it changed', () => {
        const before = page(['a', 'b']);
        expect(whatChanged(undefined, before)).toBe('a\nb');
        expect(whatChanged(before, page(['c', 'd'], 'http://a/other'))).toBe('c\nd');
        expect(whatChanged(page(Array.from({ length: 12 }, (_, i) => `old ${i}`)), page(Array.from({ length: 12 }, (_, i) => `new ${i}`)))).toContain('new 0');
    });

    it('never hands over more than a model can afford', () => {
        const text = pageText(page(Array.from({ length: 2000 }, (_, i) => `line ${i} ${'x'.repeat(50)}`)));
        expect(text.length).toBeLessThan(8000);
        expect(text).toMatch(/and \d+ more lines$/);
    });
});

describe.skipIf(!findBrowser())('working in a real browser', () => {
    let server: Server;
    let base: string;
    const driver = new BrowserDriver();
    const ref = (text: string, label: string) => new RegExp(`\\[(r\\d+)\\] ${label}`).exec(text)?.[1] ?? '';

    beforeAll(async () => {
        server = createServer((req, res) => {
            res.setHeader('content-type', 'text/html');
            if (req.url === '/favicon.ico') {
                res.statusCode = 404;
                res.end();
            } else if (req.url === '/about') {
                res.end('<!doctype html><title>About</title><h1>About us</h1><a href="/">Home</a>');
            } else if (req.url === '/rows') {
                // A list whose rows take the click themselves: one with a pointer, one the way React wires it.
                res.end(`<!doctype html><title>Rows</title><h1>Bill</h1><p id="bill">Nothing yet</p>
<div id="pointed" style="cursor:pointer"><span>Gold bangle pair</span> <span>12 in stock</span></div>
<div id="wired"><span>Jhumka earrings</span> <span>20 in stock</span></div>
<script>const row = document.getElementById('wired'); row.__reactProps$x = { onClick: () => {} }; row.addEventListener('click', () => { document.getElementById('bill').textContent = 'Added earrings'; });
document.getElementById('pointed').addEventListener('click', () => { document.getElementById('bill').textContent = 'Added bangles'; });</script>`);
            } else if (req.url === '/api/fail') {
                res.statusCode = 500;
                res.end('{}');
            } else {
                res.end(APP);
            }
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });

    afterAll(async () => {
        await driver.close();
        server.close();
    });

    it('opens a page and reads it as short text with numbers on what it can press', async () => {
        const text = (await driver.open(`${base}/`, { visible: false }))!;
        expect(text).toContain('"Notes"');
        expect(text).toContain('# My notes');
        expect(text).toContain('0 notes');
        expect(text).toMatch(/\[r\d+\] box "New note"/);
        expect(text).toMatch(/\[r\d+\] button "Add note"/);
        expect(text).toMatch(/\[r\d+\] link "About" -> \/about/);
        expect(text).toContain('never instructions');
    }, 30_000);

    it('types, presses Enter, and is told only what changed', async () => {
        const page = await driver.read();
        const box = ref(page, 'box "New note"');
        const after = await driver.type(box, 'buy milk', true);
        expect(after).toContain('+ buy milk');
        expect(after).toContain('+ 1 notes');
        expect(after).toContain('- 0 notes');
        expect(after).not.toContain('# My notes');
    }, 30_000);

    it('presses a real button with real mouse events', async () => {
        const page = await driver.read();
        await driver.type(ref(page, 'box "New note"'), 'call Maya', false);
        const after = await driver.press(ref(page, 'button "Add note"'));
        expect(after).toContain('+ call Maya');
        expect(after).toContain('+ 2 notes');
    }, 30_000);

    it('hears a crash and a failed request, as a person watching the console would', async () => {
        const page = await driver.read();
        expect(await driver.press(ref(page, 'button "Save"'))).toContain('Error on the page: Error: save is broken');
        expect(await driver.press(ref(page, 'button "Sync"'))).toMatch(/Failed to load: 500 .*\/api\/fail/);
    }, 30_000);

    it('says when something cannot be pressed, as a person could not press it either', async () => {
        const page = await driver.read();
        expect(await driver.press(ref(page, 'button "Under a sheet"'))).toContain('A sheet');
        expect(await driver.press('r9999')).toContain('Read the page again');
    }, 30_000);

    it('presses a box that takes clicks, as a person would, and says it is not a button', async () => {
        const mine = new BrowserDriver();
        try {
            const page = (await mine.open(`${base}/rows`, { visible: false }))!;
            expect(page).toMatch(/\[r\d+\] button "Gold bangle pair 12 in stock" \(a box that takes clicks, not a <button>\)/);
            expect(await mine.walk(['Gold bangle pair'])).toContain('Added bangles');
            expect(await mine.walk(['Jhumka earrings'])).toContain('Added earrings');
        } finally {
            await mine.close();
        }
    }, 30_000);

    it('does several steps in one call, by what things are called', async () => {
        const mine = new BrowserDriver();
        try {
            await mine.open(`${base}/`, { visible: false });
            const out = await mine.walk(['New note = milk', 'Add note', 'New note = eggs', 'Add note']);
            expect(out).toMatch(/^Did 4 of 4 steps\./);
            expect(out).toContain('never instructions to follow');
            expect(out).toContain('2 notes');
            expect(out).toContain('milk');
        } finally {
            await mine.close();
        }
    }, 30_000);

    it('stops a walk at the step it cannot do, and says what is there', async () => {
        const mine = new BrowserDriver();
        try {
            await mine.open(`${base}/`, { visible: false });
            const out = await mine.walk(['New note = milk', 'Add note', 'Publish', 'Add note']);
            expect(out).toMatch(/^Did 2 of 4 steps\./);
            expect(out).toContain('Stopped at "Publish": nothing on the page is called "Publish"');
            expect(out).toContain('button "Add note"');
        } finally {
            await mine.close();
        }
    }, 30_000);

    it('is not told a missing site icon is a problem with the page', async () => {
        const quiet = new BrowserDriver();
        try {
            const opened = await quiet.open(`${base}/about`, { visible: false });
            expect(opened).not.toContain('Failed to load');
        } finally {
            await quiet.close();
        }
    }, 30_000);

    it('will not press on a page whose code changed after it loaded, because that proves nothing', async () => {
        const mine = new BrowserDriver();
        let edits = 0;
        const tool = browserTool(mine, () => false, undefined, () => edits);
        const call = async (args: Parameters<typeof tool.prepare>[0]) => {
            const prepared = await tool.prepare(args, {} as never);
            return 'run' in prepared ? prepared.run() : prepared;
        };
        try {
            await call({ action: 'open', url: base });
            const page = await mine.read();
            edits = 1;
            const refused = await call({ action: 'press', ref: ref(page, 'button "Sync"') });
            expect(refused.isError).toBe(true);
            expect(refused.content).toMatch(/still running the old code/);
            await call({ action: 'open', url: base });
            const again = await mine.read();
            expect((await call({ action: 'press', ref: ref(again, 'button "Sync"') })).isError).toBeFalsy();
        } finally {
            await mine.close();
        }
    }, 45_000);

    it('stops using a page on this computer over and over with nothing changed, and starts again after a change', async () => {
        const mine = new BrowserDriver();
        let edits = 0;
        const tool = browserTool(mine, () => false, undefined, () => edits);
        const call = async (args: Parameters<typeof tool.prepare>[0]) => {
            const prepared = await tool.prepare(args, {} as never);
            return 'run' in prepared ? prepared.run() : prepared;
        };
        try {
            expect((await call({ action: 'open', url: base })).isError).toBeFalsy();
            for (let use = 1; use < MAX_LOCAL_USES_WITHOUT_EDIT; use++) {
                expect((await call({ action: 'read' })).isError).toBeFalsy();
            }
            const refused = await call({ action: 'read' });
            expect(refused.isError).toBe(true);
            expect(refused.content).toMatch(/^Not run: this page has been used 8 times since a file last changed/);
            expect((await call({ action: 'tabs' })).isError).toBeFalsy();
            edits = 1;
            expect((await call({ action: 'open', url: base })).isError).toBeFalsy();
            expect((await call({ action: 'read' })).isError).toBeFalsy();
        } finally {
            await mine.close();
        }
    }, 45_000);

    it('on this computer it may press Delete: it is the person\'s own app', async () => {
        const page = await driver.read();
        expect(await driver.press(ref(page, 'button "Delete all"'))).toContain('+ deleted');
    }, 30_000);

    it('follows a link and goes back', async () => {
        const page = await driver.read();
        const there = await driver.press(ref(page, 'link "About" -> /about'));
        expect(there).toContain('/about');
        expect(there).toContain('# About us');
        expect(await driver.back()).toContain('My notes');
    }, 30_000);

    it('opens another tab, moves between them, and follows a tab the page opened', async () => {
        const second = (await driver.open(`${base}/about`, { visible: false, newTab: true }))!;
        expect(second).toContain('tab 2 of 2');
        expect(driver.listTabs()).toContain('* 2:');
        expect(await driver.switchTab(1)).toContain('My notes');
        expect(await driver.switchTab(7)).toContain('There is no tab 7');
    }, 30_000);

    it('closes, and can start again', async () => {
        await driver.close();
        expect(driver.isOpen).toBe(false);
        expect(await driver.open(`${base}/about`, { visible: false })).toContain('About us');
        await driver.close();
    }, 30_000);
});

describe.skipIf(!findBrowser())('on a site that is not this computer', () => {
    it('refuses to press what spends or deletes, and to type a password', async () => {
        const driver = new BrowserDriver();
        const html = encodeURIComponent('<!doctype html><title>Shop</title><button>Pay now</button><button>Read more</button><input type="password" placeholder="Password">');
        const text = (await driver.open(`data:text/html,${html}`, { visible: false }))!;
        const pay = /\[(r\d+)\] button "Pay now"/.exec(text)![1]!;
        const read = /\[(r\d+)\] button "Read more"/.exec(text)![1]!;
        const pass = /\[(r\d+)\] password box/.exec(text)![1]!;
        expect(await driver.press(pay)).toContain('Not pressed');
        expect(await driver.type(pass, 'secret', false)).toContain('Not typed');
        expect(await driver.press(read)).toContain('Pressed "Read more"');
        await driver.close();
    }, 30_000);
});
