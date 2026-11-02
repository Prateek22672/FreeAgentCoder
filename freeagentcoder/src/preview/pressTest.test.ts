import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findBrowser } from './checkPage';
import { describePressReport, looksRisky, pageName, pressEverything, pressProblems, type PressProgress, type PressReport } from './pressTest';

const HOME = `<!doctype html><title>Shop</title><body>
<nav><a href="/about">About</a><a href="#">Dead link</a><a href="https://example.com/x">Docs</a></nav>
<button id="good" onclick="document.getElementById('out').textContent = 'added'">Add to cart</button>
<button>Does nothing</button>
<button onclick="throw new Error('cart is broken')">Crash me</button>
<button onclick="fetch('/api/fail')">Save draft</button>
<button onclick="fetch('/api/ok')">Refresh prices</button>
<button onclick="window.deleted = true; document.title = 'gone'; fetch('/api/deleted')">Delete everything</button>
<button onclick="document.getElementById('m').hidden = false">Open menu</button>
<div id="m" hidden><button onclick="document.getElementById('out').textContent = 'menu'">Inside menu</button></div>
<div style="position:relative;height:60px"><button style="position:absolute;left:0;top:0">Under a sheet</button><div style="position:absolute;inset:0;z-index:5"></div></div>
<form onsubmit="return false"><input required name="email"><button>Join</button></form>
<button disabled>Off for now</button>
<p id="out"></p></body>`;
const ABOUT = `<!doctype html><title>About</title><body><a href="/">Home</a><button onclick="this.textContent = 'thanks'">Say thanks</button></body>`;

let server: Server;
let origin = '';
const hits: string[] = [];

beforeAll(async () => {
    server = createServer((req, res) => {
        hits.push(req.url ?? '');
        if (req.url === '/api/fail') {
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
});
