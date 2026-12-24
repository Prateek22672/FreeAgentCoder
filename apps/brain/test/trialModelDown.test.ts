import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// A stand-in for the models: refuses the first `refusals` requests with `words`, then answers.
let server: Server;
let refusals = 0;
let status = 400;
let words = '';
let asked = 0;
beforeAll(async () => {
    server = createServer((req, res) => {
        req.resume();
        req.on('end', () => {
            asked++;
            if (asked <= refusals) {
                res.writeHead(status, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ status: 400, title: 'Bad Request', detail: words }));
                return;
            }
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            res.end('data: {"choices":[{"delta":{"content":"ready"}}]}\n\ndata: {"choices":[],"usage":{"total_tokens":12}}\n\ndata: [DONE]\n\n');
        });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    process.env.TRIAL_TEST_UPSTREAM = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => {
    asked = 0;
    status = 400;
});

const { handleTrial } = await import('../lib/trialHandler');
const { extTrialStats } = await import('../lib/extTrial');

const ask = async () => {
    const later: Promise<unknown>[] = [];
    const response = await handleTrial(
        new Request('https://trial.example/v1/chat/completions', {
            method: 'POST',
            headers: { authorization: `Bearer fact_${crypto.randomUUID()}`, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
            body: JSON.stringify({ model: 'deep', stream: true, messages: [{ role: 'user', content: 'Reply with one word: ready' }] }),
        }),
        (task) => later.push(task),
    );
    const text = await response.text();
    await Promise.all(later);
    return { status: response.status, text };
};

describe('the free trial when a model is down at its provider', () => {
    it('counts and shows a request that a provider really refused', async () => {
        refusals = 1;
        words = 'messages: field required';
        expect((await ask()).status).toBe(400);
        expect(asked).toBe(1);
        expect((await extTrialStats(1))[0]!.failed).toBe(1);
    });

    it("goes on to the next model on NVIDIA's DEGRADED answer, a 400, instead of handing it to the person", async () => {
        refusals = 1;
        words = "Function id '948fe171-ce7a-4332-8bc0-5e14e90259f9': DEGRADED function cannot be invoked";
        const out = await ask();
        expect(out.status).toBe(200);
        expect(out.text).toContain('ready');
        expect(asked).toBe(2);
    });

    it('sets a model that is gone (404) aside for everyone, so the next request does not try it', async () => {
        const { store } = await import('../lib/kv');
        // The test before this one set a model aside too: start clean.
        const marks = vi.spyOn(store, 'put');
        refusals = 1;
        status = 404;
        words = 'Specified function in account is not found';
        expect((await ask()).status).toBe(200);
        expect(marks.mock.calls.map(([k]) => String(k)).filter((k) => k.startsWith('trial:busy:'))).toHaveLength(1);
        marks.mockRestore();
    });
});
