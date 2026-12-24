import { spawn, type ChildProcess } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// A stand-in model on this computer, in a process of its own so its work is not counted as the handler's: it streams
// an answer the way the providers do, then its token count.
const WORDS = 2_000;
const MODEL = `
const http = require('node:http');
let asked = 0;
const server = http.createServer((req, res) => {
    if (req.url === '/asked') { res.end(String(asked)); return; }
    asked++;
    req.resume();
    req.on('end', () => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        for (let i = 0; i < ${WORDS}; i++) res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: 'word' + i + ' ' } }] }) + '\\n\\n');
        res.write('data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 40000, completion_tokens: 4000, total_tokens: 44000 } }) + '\\n\\n');
        res.end('data: [DONE]\\n\\n');
    });
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
`;
let upstream: ChildProcess;
let base = '';
beforeAll(async () => {
    upstream = spawn(process.execPath, ['-e', MODEL], { stdio: ['ignore', 'pipe', 'inherit'] });
    const port = await new Promise<string>((resolve) => upstream.stdout!.once('data', (d: Buffer) => resolve(d.toString().trim())));
    base = `http://127.0.0.1:${port}`;
    process.env.TRIAL_TEST_UPSTREAM = base;
});
afterAll(() => {
    upstream.kill();
});
const askedCount = async () => Number(await (await fetch(`${base}/asked`)).text());

const { handleTrial } = await import('../lib/trialHandler');
const { store } = await import('../lib/kv');

/** An agent step as the extension sends it: a long system prompt, tools, the conversation so far (about 150 KB). */
function agentStep(): string {
    const tools = Array.from({ length: 14 }, (_, i) => ({ type: 'function', function: { name: `tool_${i}`, description: 'x'.repeat(600), parameters: { type: 'object', properties: { path: { type: 'string' } } } } }));
    const messages = [{ role: 'system', content: 'You are FreeAgentCoder. '.repeat(900) }, ...Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `step ${i} `.repeat(400) }))];
    return JSON.stringify({ model: 'deep', stream: true, messages, tools });
}

function trialRequest(body: string): Request {
    return new Request('https://trial.example/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: 'Bearer fact_0f8fad5b-d9cb-469f-a165-70867728950e', 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7', 'x-fac-task': 'task-handler-1' },
        body,
    });
}

describe('the free trial handler, end to end on a stand-in model', () => {
    it('streams the answer through whole and counts it, with the bookkeeping handed to after()', async () => {
        const before = (await store.counts(`pb:exttrial:day:${new Date().toISOString().slice(0, 10)}`)).tokens ?? 0;
        const later: Promise<unknown>[] = [];
        const response = await handleTrial(trialRequest(agentStep()), (task) => later.push(task));
        expect(response.status).toBe(200);
        const text = await response.text();
        expect(text).toContain('word0 ');
        expect(text).toContain(`word${WORDS - 1} `);
        expect(text).toContain('"total_tokens":44000');
        expect(later.length).toBeGreaterThan(0);
        await Promise.all(later);
        const day = new Date().toISOString().slice(0, 10);
        const counts = await store.counts(`pb:exttrial:day:${day}`);
        expect(counts.requests).toBeGreaterThanOrEqual(1);
        // Read from the end of a 2,000-piece answer: the model's own count, not an estimate.
        expect((counts.tokens ?? 0) - before).toBe(44_000);
        // Counted as answered on this site: only the Worker sets TRIAL_RUNTIME to cloudflare.
        expect(counts['via:vercel']).toBeGreaterThanOrEqual(1);
        expect(counts['via:cloudflare']).toBeUndefined();
    });

    it('counts a request the extension sent here because the Cloudflare address could not answer it', async () => {
        const request = trialRequest(agentStep());
        const marked = new Request(request, { headers: { ...Object.fromEntries(request.headers), 'x-fac-fallback': '1', 'x-fac-fallback-why': 'cf-1101' } });
        const later: Promise<unknown>[] = [];
        await (await handleTrial(marked, (task) => later.push(task))).text();
        await Promise.all(later);
        const counts = await store.counts(`pb:exttrial:day:${new Date().toISOString().slice(0, 10)}`);
        expect(counts.fallbacks).toBeGreaterThanOrEqual(1);
        // With the reason the extension gave (0.6.8), for the admin's "Why".
        expect(counts['fb:cf-1101']).toBe(1);
        // A reason that is not a plain word is not kept as one.
        const fresh = trialRequest(agentStep());
        const odd = new Request(fresh, { headers: { ...Object.fromEntries(fresh.headers), 'x-fac-fallback': '1', 'x-fac-fallback-why': '<script>' } });
        await (await handleTrial(odd, (task) => later.push(task))).text();
        await Promise.all(later);
        expect((await store.counts(`pb:exttrial:day:${new Date().toISOString().slice(0, 10)}`))['fb:unknown']).toBeGreaterThanOrEqual(1);
    });

    it('stays cheap: a guard against a large regression in CPU per request', async () => {
        const body = agentStep();
        const one = async () => {
            const later: Promise<unknown>[] = [];
            const response = await handleTrial(trialRequest(body), (task) => later.push(task));
            await response.text();
            await Promise.all(later);
        };
        // Warmed up first, as a Worker instance is after its first request; then the average over many, since Windows
        // reports CPU time only in steps of about 15 ms.
        for (let i = 0; i < 3; i++) await one();
        const runs = 30;
        const before = process.cpuUsage();
        for (let i = 0; i < runs; i++) await one();
        const used = process.cpuUsage(before);
        const average = (used.user + used.system) / 1000 / runs;
        console.log(`CPU per request (ms), 150 KB request, ${WORDS}-chunk answer: ${average.toFixed(2)} on average over ${runs}`);
        // Node's HTTP client and streams are JavaScript, so this is many times what a Cloudflare Worker counts (there they
        // are native): measured apart, the handler's own work is about 1.1 ms (parse 0.1, rewrite 0.2, stream loop 0.8).
        expect(average).toBeLessThan(40);
        expect(await askedCount()).toBeGreaterThan(0);
    });
});
