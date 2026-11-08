import { spawn, type ChildProcess } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// A request on Cloudflare's free plan may make 50 calls in all (each storage read or write, each model request), the
// counting after the answer included. A new Worker instance once made about 60 (it worked the shared cap out itself,
// some 40 reads) and failed its first request. These count every call as the Worker would.
process.env.TRIAL_RUNTIME = 'cloudflare';
const LIMIT = 50;

const MODEL = `
const http = require('node:http');
const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: 'ready' } }] }) + '\\n\\n');
        res.write('data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 8, completion_tokens: 1, total_tokens: 9 } }) + '\\n\\n');
        res.end('data: [DONE]\\n\\n');
    });
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
`;
let upstream: ChildProcess;
beforeAll(async () => {
    upstream = spawn(process.execPath, ['-e', MODEL], { stdio: ['ignore', 'pipe', 'inherit'] });
    const port = await new Promise<string>((resolve) => upstream.stdout!.once('data', (d: Buffer) => resolve(d.toString().trim())));
    process.env.TRIAL_TEST_UPSTREAM = `http://127.0.0.1:${port}`;
});
afterAll(() => {
    upstream.kill();
});

const { handleTrial } = await import('../lib/trialHandler');
const { liveTrialSettings, refreshSharedCapacity, SHARED_CAP } = await import('../lib/trialCapacity');
const { store } = await import('../lib/kv');

// Every storage call is one request to the store in production (Supabase or Upstash), and every fetch is a model call.
let calls = 0;
const methods = store as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
for (const name of ['counts', 'getMany', 'memberCount', 'addCounts', 'addMember', 'put', 'firstIn']) {
    const original = methods[name]!.bind(store);
    methods[name] = (...args: unknown[]) => {
        calls++;
        return original(...args);
    };
}
const realFetch = globalThis.fetch;
globalThis.fetch = ((...args: Parameters<typeof fetch>) => {
    calls++;
    return realFetch(...args);
}) as typeof fetch;

/** As a new Worker instance starts: nothing worked out or kept in memory yet. */
function newInstance(): void {
    const shared = globalThis as unknown as { __trialCap?: unknown; __poolCache?: unknown };
    shared.__trialCap = undefined;
    shared.__poolCache = undefined;
}

function trialRequest(): Request {
    return new Request('https://trial.example/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: `Bearer fact_${crypto.randomUUID()}`, 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.8', 'x-fac-task': 'budget-task-1' },
        body: JSON.stringify({ model: 'fast', stream: true, messages: [{ role: 'user', content: 'Reply with one word: ready' }] }),
    });
}

describe('the free trial on a Worker stays inside its 50 calls a request', () => {
    it('answers the first request of a new instance, its counting included, well inside the limit', async () => {
        newInstance();
        calls = 0;
        const later: Promise<unknown>[] = [];
        const response = await handleTrial(trialRequest(), (task) => later.push(task));
        expect(response.status).toBe(200);
        expect(await response.text()).toContain('ready');
        await Promise.all(later);
        console.log(`Calls for the first request of a new Worker instance: ${calls} of ${LIMIT}`);
        // Room left for a few keys failing over on a bad day (a model call and its bookkeeping each).
        expect(calls).toBeLessThanOrEqual(30);
    });

    it('reads the cap the timer keeps (one read), never works it out in a request', async () => {
        // A pool to plan with: one free Groq key, enabled.
        await store.put('pb:keypool', JSON.stringify([{ id: 'k1', provider: 'groq', label: 'one', cipher: 'x', last4: '1234', enabled: true, addedAt: 1 }]), 60);
        newInstance();
        calls = 0;
        const capacity = await refreshSharedCapacity();
        const timerCalls = calls;
        expect(capacity?.cap).toBeGreaterThan(0);
        // The timer's run has a budget of its own, and fits in it.
        expect(timerCalls).toBeLessThan(LIMIT);
        expect(await store.getMany([SHARED_CAP])).not.toEqual([null]);

        newInstance();
        calls = 0;
        const settings = await liveTrialSettings();
        expect(calls).toBe(2); // the settings, and the kept cap
        expect(settings.dailyCap).toBe(capacity!.cap);
    });

    it('on the site (no such limit) works the cap out itself, as before, and keeps it for the Worker', async () => {
        process.env.TRIAL_RUNTIME = '';
        try {
            await store.put(SHARED_CAP, '', 1);
            newInstance();
            calls = 0;
            const settings = await liveTrialSettings();
            console.log(`Calls to work the cap out (what a new Worker instance used to make in its first request): ${calls}`);
            expect(calls).toBeGreaterThan(30);
            expect(settings.dailyCap).toBeGreaterThan(0);
            expect(await store.getMany([SHARED_CAP])).not.toEqual(['']);
        } finally {
            process.env.TRIAL_RUNTIME = 'cloudflare';
        }
    });

    it('falls back to the typed caps before the timer has run, still in one read', async () => {
        await store.put(SHARED_CAP, '', 1);
        newInstance();
        calls = 0;
        const settings = await liveTrialSettings();
        expect(calls).toBe(2);
        expect(settings.dailyCap).toBeGreaterThan(0);
    });
});
