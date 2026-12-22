import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserPipe } from './browserPipe';
import { findBrowser } from './checkPage';
import { startProbeProxy, type ProbeProxy } from './probeProxy';

/** An app on one port and its backend on another, as in a real project: the check must not break the calls between them. */
const listen = (server: http.Server) => new Promise<number>((resolve) => server.listen(0, () => resolve((server.address() as AddressInfo).port)));

describe("a check of an app that calls its own backend", () => {
    let appOrigin = '';
    let allow = '';
    let apiPort = 0;
    let proxy: ProbeProxy;
    const api = http.createServer((request, response) => {
        // As the Express "cors" package does: the header only for the one address the project allows.
        if (request.headers.origin === allow) {
            response.setHeader('access-control-allow-origin', allow);
        }
        response.end(`Pong from ${request.url}`);
    });
    const app = http.createServer((_request, response) => {
        response.setHeader('content-type', 'text/html');
        response.end(`<!doctype html><head></head><body><p id="a">wait</p><p id="b">wait</p><script>
            const say = (id, text) => { document.getElementById(id).textContent = text; };
            fetch('http://localhost:${apiPort}/api/ping').then((r) => r.text()).then((t) => say('a', t)).catch(() => say('a', 'failed'));
            const x = new XMLHttpRequest(); x.open('GET', 'http://localhost:${apiPort}/api/two'); x.onload = () => say('b', x.responseText); x.onerror = () => say('b', 'failed'); x.send();
        </script></body>`);
    });

    beforeAll(async () => {
        apiPort = await listen(api);
        appOrigin = `http://localhost:${await listen(app)}`;
        allow = appOrigin;
        proxy = await startProbeProxy(appOrigin, '');
    });
    afterAll(() => {
        proxy.close();
        api.close();
        app.close();
    });

    it("the backend sees the app's own address, and answers", async () => {
        const answer = await fetch(`${proxy.origin}/__fac_api/${apiPort}/api/ping`);
        expect([answer.status, await answer.text()]).toEqual([200, 'Pong from /api/ping']);
    });

    it("a backend that refuses the app's real address is still refused", async () => {
        allow = 'http://localhost:1';
        const answer = await fetch(`${proxy.origin}/__fac_api/${apiPort}/api/ping`);
        expect(answer.status).toBe(502);
        expect(await answer.text()).toContain(`does not allow requests from ${appOrigin}`);
        allow = appOrigin;
    });

    it('in a real browser, fetch and XMLHttpRequest both reach the backend', async () => {
        const found = await findBrowser();
        if (!found) {
            return;
        }
        const browser = await BrowserPipe.open(found, { width: 600, height: 400 });
        try {
            const { targetId } = await browser.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
            const { sessionId } = await browser.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
            await browser.send('Page.enable', {}, sessionId);
            await browser.send('Page.navigate', { url: proxy.origin }, sessionId);
            await new Promise((resolve) => setTimeout(resolve, 1500));
            const out = await browser.send<{ result: { value: string } }>('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true }, sessionId);
            expect(out.result.value).toContain('Pong from /api/ping');
            expect(out.result.value).toContain('Pong from /api/two');
        } finally {
            browser.close();
        }
    }, 40_000);
});
