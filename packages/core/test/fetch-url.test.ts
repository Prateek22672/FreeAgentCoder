import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchUrlTool, pageFacts, readPage } from '../src/node/fetch-url';
import type { ToolContext, ToolResult } from '../src/tools/types';

/** A React site as its server sends it: a title, its data and an empty root (foliofyx.in). */
const SHELL = `<!doctype html><html><head><title>Free AI Website Builder | FolioFYX</title><meta content="Build a portfolio in minutes &amp; host it free." name="description"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"FolioFYX","founder":{"@type":"Person","name":"A. Founder"},"logo":"https://x/logo.png"}</script></head><body><div id="root"></div><script src="/app.js"></script></body></html>`;
const PLAIN = `<html><head><title>Plans</title></head><body><h1>Plans</h1><p>${'Free forever for one site, Pro for teams. '.repeat(15)}</p><a href="/pricing">See pricing</a> <a href="#top">Top</a></body></html>`;

let server: http.Server;
let origin = '';

beforeAll(async () => {
  // Express's answer to a GET on a POST-only route.
  server = http.createServer((req, res) => {
    if (req.url === '/shell') {
      res.writeHead(200, { 'content-type': 'text/html' }).end(SHELL);
    } else if (req.url === '/plain') {
      res.writeHead(200, { 'content-type': 'text/html' }).end(PLAIN);
    } else if (req.url === '/api/health') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    } else {
      res.writeHead(404, { 'content-type': 'text/html' }).end(`<!DOCTYPE html><html><body><pre>Cannot GET ${req.url}</pre></body></html>`);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

async function fetchOnce(url: string): Promise<ToolResult> {
  const ctx = { signal: new AbortController().signal } as unknown as ToolContext;
  const prepared = await fetchUrlTool.prepare({ url }, ctx);
  return 'run' in prepared ? prepared.run() : prepared;
}

describe('fetching a local API', () => {
  it('says a 404 to a GET does not mean a POST route is missing, with the server’s own words and the request to send', async () => {
    const result = await fetchOnce(`${origin}/api/auth/login`);
    expect(result.isError).toBe(true);
    expect(result.content).toContain('returned HTTP 404 Not Found ("Cannot GET /api/auth/login")');
    expect(result.content).toContain('fetch_url only sends GET');
    expect(result.content).toContain(`curl -s -X POST ${origin}/api/auth/login`);
  });

  it('still reads a local page that answers', async () => {
    const result = await fetchOnce(`${origin}/api/health`);
    expect(result.isError).toBeFalsy();
    expect(result.content).toContain('"ok": true');
  });
});

describe('reading a web page', () => {
  const signal = new AbortController().signal;

  it('keeps what the page says about itself: its title, description and structured data, without pictures', () => {
    const facts = pageFacts(SHELL);
    expect(facts).toContain('Title: Free AI Website Builder | FolioFYX');
    expect(facts).toContain('Description: Build a portfolio in minutes & host it free.');
    expect(facts).toContain('"founder":{"@type":"Person","name":"A. Founder"}');
    expect(facts).not.toContain('logo');
  });

  it('reads a page its scripts draw in a browser, and still has the facts without one', async () => {
    const drawn = `<html><body><h1>Your portfolio, live in minutes</h1><p>${'Pick a design, add your work and publish. '.repeat(20)}</p></body></html>`;
    const page = await readPage(`${origin}/shell`, { signal, render: async () => drawn });
    expect(page.ok && page.rendered).toBe(true);
    expect(page.ok && page.text).toContain('Your portfolio, live in minutes');
    expect(page.ok && page.text).toContain('A. Founder');
    const bare = await readPage(`${origin}/shell`, { signal });
    expect(bare.ok && bare.text).toContain('Title: Free AI Website Builder | FolioFYX');
  });

  it('keeps links to the site’s other pages as full addresses, and opens no browser for a page with words', async () => {
    let opened = false;
    const page = await readPage(`${origin}/plain`, {
      signal,
      render: async () => {
        opened = true;
        return '';
      },
    });
    expect(opened).toBe(false);
    expect(page.ok && page.text).toContain(`[See pricing](${origin}/pricing)`);
    expect(page.ok && page.text).toContain('Top');
    expect(page.ok && page.text).not.toContain('#top');
  });
});
