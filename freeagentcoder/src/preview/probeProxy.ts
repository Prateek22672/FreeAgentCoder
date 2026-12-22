import * as http from 'node:http';
import * as net from 'node:net';
import type { AddressInfo } from 'node:net';
import { answerWait, PHONE_PATH, phoneFrame, WAIT_PATH } from './checkPage';

/**
 * Stands in front of an app running on this computer (a Vite, Next or Express
 * dev server) for a check run: every request and websocket is passed through
 * unchanged, and the probe script is added to each HTML page, so a running app
 * gets the same layout, phone and quality checks as a plain page.
 *
 * Only for addresses on this computer, bound to 127.0.0.1, and closed after
 * the check. The app sees its own address as the host and origin, so dev
 * servers that guard against other sites (Vite's host check, Next's dev
 * origins) treat the browser as their own.
 *
 * The app's calls to another server on this computer (a backend on its own port)
 * go through here too, carrying the app's own address as their origin. Without
 * this they carried the helper's address, the backend's CORS rules refused them,
 * and the check reported a broken page that was not broken: on 22 Dec a run then
 * rewrote a user's server.js to "fix" it. A backend that refuses the app's real
 * address is still refused, so a true CORS fault still shows.
 */

export interface ProbeProxy {
    /** `http://127.0.0.1:<port>`, with no trailing slash. */
    origin: string;
    close(): void;
}

const LOCAL = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

/** Whether `url` is an app on this computer, the only kind this proxies. */
export function isLocalAddress(url: string): boolean {
    try {
        return LOCAL.test(new URL(url).origin);
    } catch {
        return false;
    }
}

/** Where the page's calls to another server on this computer are sent, then the port and the path. */
export const API_PATH = '/__fac_api/';

/** Run before the page's own scripts: fetch and XMLHttpRequest to another local port are pointed at the helper. */
export function apiThroughHelper(appOrigin: string): string {
    return `(() => {
  const APP = ${JSON.stringify(appOrigin)};
  const through = (url) => {
    try {
      const u = new URL(url, location.href);
      if (!/^https?:$/.test(u.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || u.origin === location.origin) return url;
      if (u.origin === APP) return location.origin + u.pathname + u.search;
      return location.origin + '${API_PATH}' + (u.port || '80') + u.pathname + u.search;
    } catch { return url; }
  };
  const fetched = window.fetch;
  if (fetched) window.fetch = function (input, init) {
    if (typeof input === 'string' || input instanceof URL) return fetched.call(this, through(String(input)), init);
    if (input && input.url && through(input.url) !== input.url) return fetched.call(this, new Request(through(input.url), input), init);
    return fetched.call(this, input, init);
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { return open.call(this, method, through(String(url)), ...rest); };
})();`;
}

/**
 * Adds `script` before the page's closing body tag (or at the end), and
 * `early` right after the opening head tag, before any of the page's own
 * scripts. A closing tag inside a script would end it early, so it is escaped.
 */
export function injectInto(html: string, script: string, early?: string): string {
    const tag = (code: string) => `<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`;
    // Where the early script goes is found in the page as it came, before anything is added to it: after the opening
    // head (or html) tag, else after the doctype, so it still runs before the page's own scripts.
    const opening = /<head[^>]*>/i.exec(html) ?? /<html[^>]*>/i.exec(html);
    const doctype = /^\s*<!doctype[^>]*>/i.exec(html);
    const at = opening ? opening.index + opening[0].length : doctype ? doctype[0].length : 0;
    const out = early ? html.slice(0, at) + tag(early) + html.slice(at) : html;
    if (!script) {
        return out;
    }
    const end = out.toLowerCase().lastIndexOf('</body>');
    return end === -1 ? out + tag(script) : out.slice(0, end) + tag(script) + out.slice(end);
}

/** One call to another local server, sent as the app itself would send it, and refused where the app would be. */
function passToApi(request: http.IncomingMessage, response: http.ServerResponse, appOrigin: string): void {
    const match = /^\/__fac_api\/(\d{1,5})(\/.*)?$/.exec(request.url ?? '');
    if (!match) {
        response.writeHead(404).end();
        return;
    }
    const port = Number(match[1]);
    const headers: http.OutgoingHttpHeaders = { ...request.headers, host: `localhost:${port}`, origin: appOrigin, referer: `${appOrigin}/` };
    // `localhost`, so that a server listening only on IPv6 (or only on IPv4) is still reached.
    const forward = http.request({ host: 'localhost', port, method: request.method, path: match[2] ?? '/', headers }, (answer) => {
        const allowed = answer.headers['access-control-allow-origin'];
        if (allowed !== appOrigin && allowed !== '*') {
            answer.resume();
            response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
            response.end(`CORS: the server on port ${port} does not allow requests from ${appOrigin}.`);
            return;
        }
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
    });
    forward.on('error', (error) => {
        if (!response.headersSent) {response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });}
        response.end(`The server on port ${port} did not answer: ${error.message}`);
    });
    request.pipe(forward);
}

export function startProbeProxy(target: string, inject: string, early?: string): Promise<ProbeProxy> {
    const upstream = new URL(target);
    if (!isLocalAddress(upstream.origin)) {
        return Promise.reject(new Error(`${target} is not on this computer.`));
    }
    const port = Number(upstream.port) || 80;
    const host = upstream.hostname.replace(/^\[|\]$/g, '');
    const headersFor = (incoming: http.IncomingHttpHeaders): http.OutgoingHttpHeaders => {
        const headers: http.OutgoingHttpHeaders = { ...incoming, host: upstream.host };
        if (headers.origin) {headers.origin = upstream.origin;}
        if (typeof headers.referer === 'string') {headers.referer = headers.referer.replace(/^https?:\/\/[^/]+/i, upstream.origin);}
        return headers;
    };

    const server = http.createServer((request, response) => {
        if (request.url?.startsWith(`${WAIT_PATH}?`)) {
            answerWait(request.url, response);
            return;
        }
        if (request.url?.startsWith(`${PHONE_PATH}?`)) {
            response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
            response.end(phoneFrame(new URL(request.url, 'http://x').searchParams.get('path') ?? '/'));
            return;
        }
        if (request.url?.startsWith(API_PATH)) {
            passToApi(request, response, upstream.origin);
            return;
        }
        const headers = headersFor(request.headers);
        // Pages come back uncompressed, so the probe can be added to them.
        headers['accept-encoding'] = 'identity';
        const forward = http.request({ host, port, method: request.method, path: request.url, headers }, (answer) => {
            const type = String(answer.headers['content-type'] ?? '');
            if (!type.includes('text/html')) {
                response.writeHead(answer.statusCode ?? 502, answer.headers);
                answer.pipe(response);
                return;
            }
            const chunks: Buffer[] = [];
            answer.on('data', (chunk: Buffer) => chunks.push(chunk));
            answer.on('end', () => {
                const body = injectInto(Buffer.concat(chunks).toString('utf8'), inject, apiThroughHelper(upstream.origin) + (early ?? ''));
                const out: http.OutgoingHttpHeaders = { ...answer.headers, 'cache-control': 'no-store' };
                delete out['content-length'];
                delete out['content-encoding'];
                delete out['content-security-policy'];
                response.writeHead(answer.statusCode ?? 200, out);
                response.end(body);
            });
        });
        forward.on('error', (error) => {
            if (!response.headersSent) {response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });}
            response.end(`The app did not answer: ${error.message}`);
        });
        request.pipe(forward);
    });

    // Live reload (Vite, Next) talks over a websocket: pass it through as raw bytes.
    server.on('upgrade', (request, socket, head) => {
        const link = net.connect(port, host, () => {
            const headers = headersFor(request.headers);
            const lines = [`${request.method} ${request.url} HTTP/${request.httpVersion}`];
            for (const [name, value] of Object.entries(headers)) {
                for (const one of Array.isArray(value) ? value : [value]) {if (one !== undefined) {lines.push(`${name}: ${one}`);}}
            }
            link.write(`${lines.join('\r\n')}\r\n\r\n`);
            if (head.length) {link.write(head);}
            link.pipe(socket);
            socket.pipe(link);
        });
        const drop = () => {
            link.destroy();
            socket.destroy();
        };
        link.on('error', drop);
        socket.on('error', drop);
    });

    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port: own } = server.address() as AddressInfo;
            resolve({
                origin: `http://127.0.0.1:${own}`,
                close: () => {
                    server.closeAllConnections?.();
                    server.close();
                },
            });
        });
    });
}
