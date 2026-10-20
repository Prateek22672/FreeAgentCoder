import * as http from 'node:http';
import * as net from 'node:net';
import type { AddressInfo } from 'node:net';
import { PHONE_PATH, phoneFrame } from './checkPage';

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

/** Adds the script before the page's closing body tag (or at the end); a closing tag inside it would end it early. */
export function injectInto(html: string, script: string): string {
    const tag = `<script>${script.replace(/<\/script/gi, '<\\/script')}</script>`;
    const end = html.toLowerCase().lastIndexOf('</body>');
    return end === -1 ? html + tag : html.slice(0, end) + tag + html.slice(end);
}

export function startProbeProxy(target: string, inject: string): Promise<ProbeProxy> {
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
        if (request.url?.startsWith(`${PHONE_PATH}?`)) {
            response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
            response.end(phoneFrame(new URL(request.url, 'http://x').searchParams.get('path') ?? '/'));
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
                const body = injectInto(Buffer.concat(chunks).toString('utf8'), inject);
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
