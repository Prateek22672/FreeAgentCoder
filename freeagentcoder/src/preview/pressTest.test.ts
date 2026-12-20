import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signInScript } from '../agent/signInCheck';
import { findBrowser } from './checkPage';
import { describePressReport, looksRisky, pageName, pressEverything, pressProblems, type PressProgress, type PressReport } from './pressTest';

const HOME = `<!doctype html><title>Shop</title><body>
<nav><a href="/about">About</a><a href="#">Dead link</a><a href="https://example.com/x">Docs</a></nav>
<button id="good" onclick="document.getElementById('out').textContent = 'added'">Add to cart</button>
<button>Does nothing</button>
<button>-1</button>
<button onclick="throw new Error('cart is broken')">Crash me</button>
<button onclick="fetch('/api/fail')">Save draft</button>
<button onclick="fetch('/api/ok')">Refresh prices</button>
<button onclick="window.deleted = true; document.title = 'gone'; fetch('/api/deleted')">Delete everything</button>
<button onclick="document.getElementById('m').hidden = false">Open menu</button>
<div id="m" hidden><button onclick="document.getElementById('out').textContent = 'menu'">Inside menu</button></div>
<div style="position:relative;height:60px"><button style="position:absolute;left:0;top:0">Under a sheet</button><div style="position:absolute;inset:0;z-index:5"></div></div>
<div class="modal" style="position:fixed;inset:0;opacity:0;pointer-events:none"><div class="panel"><button>Keep Booking</button><button>Yes, Cancel</button></div></div>
<aside inert><button>Inert drawer button</button></aside>
<nav style="position:fixed;top:0;left:0;width:240px;transform:translateX(-100%)"><button>Slid away</button></nav>
<form onsubmit="return false"><input required name="email"><button>Join</button></form>
<form onsubmit="event.preventDefault(); if (!this.pet.value || !this.day.value || !this.at.value || !this.kind.value || !this.phone.value) throw new Error('the booking form was sent empty'); document.getElementById('out').textContent = 'booked ' + this.pet.value + ' ' + this.day.value;"><label>Pet name <input name="pet"></label><label>Phone <input type="tel" name="phone"></label><label>Day <input type="date" name="day"></label><label>Time <input type="time" name="at"></label><select name="kind"><option value="">Choose…</option><option value="bath">Bath</option></select><button type="submit">Save booking</button></form>
<button disabled>Off for now</button>
<button onclick="window.open('tel:+919876543210', '_self')">Call Priya</button>
<button onclick="window.open('https://wa.me/919876543210', '_blank')">WhatsApp Priya</button>
<button onclick="const a = document.createElement('a'); a.href = window.URL.createObjectURL(new Blob(['a,b'], { type: 'text/csv' })); a.download = 'activity.csv'; a.click();">Export CSV</button>
<button onclick="if (window.chosen) document.getElementById('out').textContent = ''">Clear Filters</button>
<button onclick="window.print()">Print bill</button>
<p id="out"></p></body>`;
const ABOUT = `<!doctype html><title>About</title><body><a href="/">Home</a><button onclick="this.textContent = 'thanks'">Say thanks</button></body>`;
// A small app with sign-in: a landing page whose Sign in is a plain link, a form that signs in (a cookie) and moves on
// without loading a page, and a page behind sign-in whose button only works signed in.
const LANDING = `<!doctype html><title>Notes</title><body><a href="/signin">Sign in</a><h1>Notes</h1></body>`;
const SIGN_IN = `<!doctype html><title>Sign in</title><body><form id="f"><input type="email" name="email"><input type="password" name="pw"><button type="submit">Sign in</button></form>
<script>document.getElementById('f').onsubmit = (e) => { e.preventDefault(); document.cookie = 'sid=ok; path=/'; history.pushState({}, '', '/app'); document.body.innerHTML = '<h1>Your notes</h1><a href="/app">Notes</a>'; };</script></body>`;
const APP = `<!doctype html><title>Your notes</title><body><h1>Your notes</h1>
<button onclick="fetch('/api/archive').then((r) => { if (!r.ok) throw new Error('not signed in'); document.getElementById('o').textContent = 'archived'; })">Archive note</button><p id="o"></p><button>Sign out</button></body>`;

let server: Server;
let origin = '';
const hits: string[] = [];

beforeAll(async () => {
    server = createServer((req, res) => {
        hits.push(req.url ?? '');
        const signedIn = /(?:^|;\s*)sid=ok/.test(req.headers.cookie ?? '');
        if (req.url === '/notes') {
            res.writeHead(200, { 'content-type': 'text/html' }).end(LANDING);
        } else if (req.url === '/signin') {
            res.writeHead(200, { 'content-type': 'text/html' }).end(SIGN_IN);
        } else if (req.url === '/app') {
            if (signedIn) {
                res.writeHead(200, { 'content-type': 'text/html' }).end(APP);
            } else {
                res.writeHead(302, { location: '/signin' }).end();
            }
        } else if (req.url === '/api/archive') {
            res.writeHead(signedIn ? 200 : 401).end(signedIn ? 'ok' : 'no');
        } else if (req.url === '/api/fail') {
            res.writeHead(500).end('no');
        } else if (req.url?.startsWith('/api/')) {
            res.writeHead(200).end('ok');
        } else {
            res.writeHead(200, { 'content-type': 'text/html' }).end(req.url === '/about' ? ABOUT : HOME);
        }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
    server.close();
});

describe('words that mean a press could do harm', () => {
    it('are told from ordinary ones', () => {
        for (const label of ['Delete', 'Remove item', 'Pay now', 'Log out', 'Sign out', 'Checkout', 'Send message', 'Cancel subscription']) {
            expect(looksRisky(label), label).toBe(true);
        }
        for (const label of ['Add to cart', 'Open menu', 'Sign in', 'Cancel', 'Save', 'Sender details']) {
            expect(looksRisky(label), label).toBe(false);
        }
    });
});

describe('page names', () => {
    it('are the path and the query', () => {
        expect(pageName('http://localhost:5173/shop?x=1#top')).toBe('/shop?x=1');
    });
});

describe('the agentic test, in a real browser', async () => {
    const browser = await findBrowser();
    let report: PressReport;
    const seen: PressProgress[] = [];

    it.skipIf(!browser)('presses everything it can reach', async () => {
        report = await pressEverything(browser!, `${origin}/`, { onProgress: (p) => seen.push(p) });
        expect(report.pages).toEqual(['/', '/about']);
    }, 120_000);

    const result = (label: string) => report.results.find((r) => r.label === label);

    it.skipIf(!browser)('knows what worked', () => {
        for (const label of ['Add to cart', 'About', 'Open menu', 'Refresh prices', 'Say thanks']) {
            expect(result(label)?.outcome, label).toBe('worked');
        }
    });

    it.skipIf(!browser)('counts a button that opens a call, WhatsApp or another site as working, without opening it (the tuition app, 28 Nov)', () => {
        expect(result('Call Priya')?.outcome).toBe('worked');
        expect(result('WhatsApp Priya')?.outcome).toBe('worked');
    });

    it.skipIf(!browser)('reaches what a press opened', () => {
        expect(result('Inside menu')?.outcome).toBe('worked');
    });

    it.skipIf(!browser)('finds a button and a link that do nothing', () => {
        expect(result('Does nothing')?.outcome).toBe('dead');
        expect(result('Crash me')?.outcome).toBe('error');
    });

    it.skipIf(!browser)('finds an error, and a failed request', () => {
        expect(result('Crash me')?.detail).toContain('cart is broken');
        expect(result('Save draft')?.outcome).toBe('error');
        expect(result('Save draft')?.detail).toContain('500');
    });

    it.skipIf(!browser)('finds a button something sits on top of', () => {
        expect(result('Under a sheet')?.outcome).toBe('covered');
    });

    it.skipIf(!browser)('leaves alone what a person cannot see: a closed modal, an inert drawer, a drawer slid off the side (21 Nov)', () => {
        expect(result('Keep Booking')).toBeUndefined();
        expect(result('Yes, Cancel')).toBeUndefined();
        expect(result('Inert drawer button')).toBeUndefined();
        expect(result('Slid away')).toBeUndefined();
    });

    it.skipIf(!browser)('never presses what could do harm, and says so', () => {
        expect(hits).not.toContain('/api/deleted');
        expect(result('Delete everything')).toBeUndefined();
        expect(report.risky.map((r) => r.label)).toContain('Delete everything');
    });

    it.skipIf(!browser)('does not leave the app, and does not press what is switched off', () => {
        expect(report.leaving.map((r) => r.label)).toContain('Docs');
        expect(result('Off for now')).toBeUndefined();
    });

    it.skipIf(!browser)('does not call a form that needs filling in dead', () => {
        expect(result('Join')?.outcome).toBe('needs-input');
    });

    it.skipIf(!browser)('fills a form a Save button sends with sample values, then presses it (28 Nov: agents wrote ~30 steps of scripts for this)', () => {
        // Sent empty, the form throws: worked means every field was filled, the date and time in their own formats.
        expect(result('Save booking')?.outcome).toBe('worked');
    });

    it.skipIf(!browser)('does not call a minus that lowers nothing dead: it may be at its lowest (the desk upgrade, 28 Nov)', () => {
        expect(result('-1')?.outcome).toBe('at-limit');
        expect(pressProblems(report).map((p) => p.label)).not.toContain('-1');
        expect(describePressReport(report)).toContain('Not counted as problems: -1 on /');
    });

    it.skipIf(!browser)('counts a file the page saves as working, and a Clear with nothing chosen as no problem (the desk upgrade, 8 Dec)', () => {
        expect(result('Export CSV')?.outcome).toBe('worked');
        expect(result('Clear Filters')?.outcome).toBe('at-limit');
        expect(pressProblems(report).map((p) => p.label)).not.toContain('Clear Filters');
    });

    it.skipIf(!browser)('counts Print as working, though a test browser never shows the print window (the shop kit, 16 Dec)', () => {
        expect(result('Print bill')?.outcome).toBe('worked');
    });

    it.skipIf(!browser)('counts honestly as it goes, and ends with all of them', () => {
        const last = seen.at(-1)!;
        expect(last.state).toBe('done');
        expect(last.done).toBe(report.results.length);
        expect(last.total).toBe(report.results.length);
        for (const p of seen) {
            expect(p.done).toBeLessThanOrEqual(p.total);
        }
        expect(last.problems.length).toBe(pressProblems(report).length);
    });

    it.skipIf(!browser)('gives the agent a few lines, not the whole page', () => {
        const text = describePressReport(report);
        expect(text).toContain('button "Does nothing"');
        expect(text).toContain('Delete everything');
        expect(text.length).toBeLessThan(2000);
    });

    // A real window on the desktop: only when asked for, with FAC_WATCH_TEST=1.
    it.skipIf(!browser || !process.env.FAC_WATCH_TEST)('runs in a window a person can watch, with the same results', async () => {
        const watched = await pressEverything(browser!, `${origin}/about`, { watch: true });
        expect(watched.results.find((r) => r.label === 'Say thanks')?.outcome).toBe('worked');
        // Its Home link walks on to the page with the broken buttons, which are found the same way.
        expect(watched.results.find((r) => r.label === 'Does nothing')?.outcome).toBe('dead');
    }, 120_000);

    it.skipIf(!browser)('stops at once when it is told to', async () => {
        const stop = new AbortController();
        const started = Date.now();
        const partial = await pressEverything(browser!, `${origin}/`, {
            signal: stop.signal,
            onProgress: (p) => {
                if (p.done >= 1) {
                    stop.abort();
                }
            },
        });
        expect(partial.cut).toBe('stopped');
        expect(Date.now() - started).toBeLessThan(30_000);
    }, 60_000);
});

describe('a sign-up form whose button says Create (16 Dec: "answered 409" on a working chatbot)', () => {
    it('is left unfilled: an account is never made up', async () => {
        const browser = await findBrowser();
        if (!browser) {
            return;
        }
        const page = `<!doctype html><title>Sign up</title><form onsubmit="fetch('/api/signup', { method: 'POST' }); return false"><input required type="email" name="email"><input required type="password" name="pw"><button>Create account</button></form>`;
        const asked: string[] = [];
        const server = createServer((request, response) => {
            asked.push(request.url ?? '');
            response.statusCode = request.url === '/api/signup' ? 409 : 200;
            response.setHeader('content-type', 'text/html');
            response.end(page);
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        try {
            const report = await pressEverything(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, {});
            expect(report.results.find((r) => r.label === 'Create account')?.outcome).toBe('needs-input');
            expect(asked).not.toContain('/api/signup');
        } finally {
            server.close();
        }
    }, 90_000);
});

describe('links to a place on the page', () => {
    it('finds them fine when the site scrolls smoothly, and names one that goes nowhere', async () => {
        const browser = await findBrowser();
        if (!browser) {
            return;
        }
        const filler = '<p style="height:1200px">words</p>';
        const page = `<!doctype html><title>Smooth</title><style>html { scroll-behavior: smooth } nav { position: sticky; top: 0; background: #fff }</style><nav><a href="#one">One</a> <a href="#two">Two</a> <a href="#gone">Gone</a></nav>${filler}<h2 id="one">One</h2>${filler}<h2 id="two">Two</h2>${filler}<footer><a href="#one">One again</a> <a href="#two">Two again</a></footer>`;
        const server = createServer((_request, response) => {
            response.setHeader('content-type', 'text/html');
            response.end(page);
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        try {
            const report = await pressEverything(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, {});
            const outcome = Object.fromEntries(report.results.map((r) => [r.label, r.outcome]));
            expect(outcome).toMatchObject({ One: 'worked', Two: 'worked', 'One again': 'worked', 'Two again': 'worked', Gone: 'dead' });
            expect(report.results.find((r) => r.label === 'Gone')?.detail).toContain('#gone');
        } finally {
            server.close();
        }
    }, 90_000);

    it('leaves the page\'s own <html> as it came, so React finds no attribute it did not render (17 Dec: a Next.js blog)', async () => {
        const browser = await findBrowser();
        if (!browser) {
            return;
        }
        // As React's hydration sees it: <html> must still be what the server sent when the page's scripts run.
        const page = `<!doctype html><html lang="en"><title>Blog</title><style>html { scroll-behavior: smooth }</style><script>document.addEventListener('DOMContentLoaded', () => { if (document.documentElement.hasAttribute('style')) console.error('html has a style the server never sent'); });</script><a href="#end">Read on</a><p style="height:1600px">words</p><h2 id="end">End</h2></html>`;
        const server = createServer((_request, response) => {
            response.setHeader('content-type', 'text/html');
            response.end(page);
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        try {
            const report = await pressEverything(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, {});
            expect(report.pageErrors).toEqual([]);
            expect(Object.fromEntries(report.results.map((r) => [r.label, r.outcome]))).toMatchObject({ 'Read on': 'worked' });
        } finally {
            server.close();
        }
    }, 90_000);
});

describe('a tab already chosen (17 Dec: a café menu was told its "Coffee & Tea" tab did nothing, "fixed" it and broke all three)', () => {
    it('is the chosen one when marked with aria-current or aria-checked, and the others still work', async () => {
        const browser = await findBrowser();
        if (!browser) {
            return;
        }
        // As React does: nothing is written when the tab pressed is the one already chosen.
        const pick = (name: string) => `if (this.hasAttribute('aria-current')) return; document.querySelectorAll('nav button').forEach((b) => b.toggleAttribute('aria-current', b.textContent === '${name}')); document.getElementById('list').textContent = '${name} dishes'`;
        const page = `<!doctype html><title>Menu</title><nav><button aria-current="page" onclick="${pick('Coffee')}">Coffee</button><button onclick="${pick('Tiffin')}">Tiffin</button></nav><div role="radiogroup"><button role="radio" aria-checked="true">Veg</button></div><p id="list">Coffee dishes</p>`;
        const server = createServer((_request, response) => {
            response.setHeader('content-type', 'text/html');
            response.end(page);
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        try {
            const report = await pressEverything(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, {});
            const outcome = Object.fromEntries(report.results.map((r) => [r.label, r.outcome]));
            expect(outcome).toMatchObject({ Coffee: 'at-limit', Tiffin: 'worked', Veg: 'at-limit' });
        } finally {
            server.close();
        }
    }, 90_000);

    it('is found with no aria marks by pressing the tab beside it first, and a dead button beside another is still dead (20 Dec)', async () => {
        const browser = await findBrowser();
        if (!browser) {
            return;
        }
        // As 7books' sign-in: "Log in" and "Register" side by side, the chosen one only looking different.
        const pick = (name: string) => `if (window.mode === '${name}') return; window.mode = '${name}'; document.querySelectorAll('#modes button').forEach((b) => b.style.background = b.textContent === '${name}' ? 'white' : 'transparent'); document.getElementById('form').textContent = '${name} form'`;
        const page = `<!doctype html><title>Sign in</title><script>window.mode = 'Log in'</script><div id="modes"><button style="background:white" onclick="${pick('Log in')}">Log in</button><button style="background:transparent" onclick="${pick('Register')}">Register</button></div><p id="form">Log in form</p><div><button style="background:white">Share</button><button style="background:black;color:white" onclick="document.getElementById('form').textContent = 'saved'">Save</button></div>`;
        const server = createServer((_request, response) => {
            response.setHeader('content-type', 'text/html');
            response.end(page);
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        try {
            const report = await pressEverything(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, {});
            const outcome = Object.fromEntries(report.results.map((r) => [r.label, r.outcome]));
            expect(outcome).toMatchObject({ 'Log in': 'at-limit', Register: 'worked', Share: 'dead', Save: 'worked' });
        } finally {
            server.close();
        }
    }, 90_000);
});

describe('links to the page they are on', () => {
    it("are fine for the app's name and Home, and named when several have lost their own addresses (22 Nov)", async () => {
        const browser = await findBrowser();
        if (!browser) {
            return;
        }
        // A single-page app: a link to where you are changes nothing, as React Router's does.
        const app = (links: string) =>
            `<!doctype html><title>App</title><script>document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); if (a.href !== location.href) { history.pushState({}, '', a.href); document.querySelector('main').textContent = location.pathname; } });</script><nav>${links}</nav><main>words</main>`;
        const pages: Record<string, string> = {
            '/': app('<a href="/">Acme</a> <a href="/">Home</a> <a href="/broken">Broken</a>'),
            '/broken': app('<a href="/broken">Acme</a> <a href="/broken">Students</a> <a href="/broken">Fees</a>'),
        };
        const server = createServer((request, response) => {
            response.setHeader('content-type', 'text/html');
            response.end(pages[request.url ?? '/'] ?? pages['/']);
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        try {
            const report = await pressEverything(browser, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, {});
            const on = (page: string) => Object.fromEntries(report.results.filter((r) => r.page === page).map((r) => [r.label, r.outcome]));
            expect(on('/')).toMatchObject({ Acme: 'worked', Home: 'worked', Broken: 'worked' });
            expect(on('/broken')).toMatchObject({ Students: 'dead', Fees: 'dead' });
            expect(report.results.find((r) => r.page === '/broken' && r.label === 'Students')?.detail).toContain('links to the page it is on, as "Acme", "Fees" do');
        } finally {
            server.close();
        }
    }, 90_000);
});

describe('the agentic test on an app with sign-in', () => {
    it('signs in through the form first, then presses the pages behind it, and never signs out', async () => {
        const browser = await findBrowser();
        if (!browser) {
            return;
        }
        const before = hits.length;
        const report = await pressEverything(browser, `${origin}/notes`, { signIn: { script: signInScript({ email: 'check@example.com', password: 'Check-pass-2026!' }), pages: ['/app'] } });
        expect(report.signedIn?.path).toBe('/app');
        expect(report.pages).toContain('/app');
        const archive = report.results.find((r) => r.label === 'Archive note');
        expect(archive?.outcome).toBe('worked');
        expect(hits.slice(before)).toContain('/api/archive');
        // Sign out is never pressed, or the rest would be pressed signed out.
        expect(report.results.some((r) => r.label === 'Sign out')).toBe(false);
        expect(describePressReport(report)).toContain('signed in as the test account first');
    }, 120_000);
});
