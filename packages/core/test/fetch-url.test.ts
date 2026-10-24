import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchUrlTool } from '../src/node/fetch-url';
import type { ToolContext, ToolResult } from '../src/tools/types';

let server: http.Server;
let origin = '';

beforeAll(async () => {
  // Express's answer to a GET on a POST-only route.
  server = http.createServer((req, res) => {
    if (req.url === '/api/health') {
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
