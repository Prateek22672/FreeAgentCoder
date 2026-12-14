import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderError } from '@agentic/core';
import { ChainBuilder, fallbackWhy, PlaceHealth, placeFailed, SET_ASIDE_AFTER, SET_ASIDE_MS, shareTrialInstall, startTrialTask } from './chain';

describe('the free trial provider', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('sends the current task id with every request, so a running task can finish past the daily limit', async () => {
        const seen: (string | null)[] = [];
        vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
            seen.push(new Headers(init.headers).get('x-fac-task'));
            const sse = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
            return new Response(sse, { headers: { 'content-type': 'text/event-stream' } });
        });
        const chain = new ChainBuilder({ onHeaders: () => undefined, onResult: () => undefined, onAttempt: () => undefined } as never);
        const [entry] = chain.build([{ model: 'deep', keys: [{ id: 'trial', provider: 'trial', label: 'FreeAgentCoder free trial', secret: 'fact_0f8fad5b-d9cb-469f-a165-70867728950e' }] }] as never);
        const ask = async () => {
            for await (const _event of entry!.provider.stream({ model: 'deep', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [] })) {
                // drain
            }
        };
        startTrialTask('task-one-1234');
        await ask();
        await ask();
        startTrialTask('task-two-5678');
        await ask();
        expect(seen).toEqual(['task-one-1234', 'task-one-1234', 'task-two-5678']);
    });

    it('sends the counts install id only while counts are shared', async () => {
        const seen: (string | null)[] = [];
        vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
            seen.push(new Headers(init.headers).get('x-fac-install'));
            const sse = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
            return new Response(sse, { headers: { 'content-type': 'text/event-stream' } });
        });
        const chain = new ChainBuilder({ onHeaders: () => undefined, onResult: () => undefined, onAttempt: () => undefined } as never);
        const [entry] = chain.build([{ model: 'deep', keys: [{ id: 'trial', provider: 'trial', label: 'FreeAgentCoder free trial', secret: 'fact_0f8fad5b-d9cb-469f-a165-70867728950e' }] }] as never);
        const ask = async () => {
            for await (const _event of entry!.provider.stream({ model: 'deep', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [] })) {
                // drain
            }
        };
        shareTrialInstall('0b5f3c1e-7a2d-4c8e-9f10-123456789abc');
        await ask();
        shareTrialInstall(undefined);
        await ask();
        shareTrialInstall('not an id!');
        await ask();
        expect(seen).toEqual(['0b5f3c1e-7a2d-4c8e-9f10-123456789abc', null, null]);
    });
});

describe('the free trial at another address', () => {
    afterEach(() => vi.unstubAllGlobals());

    const SSE = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
    const KEY = { id: 'trial', provider: 'trial', label: 'FreeAgentCoder free trial', secret: 'fact_0f8fad5b-d9cb-469f-a165-70867728950e' };
    const WORKER = 'https://fac-trial.example.workers.dev/v1';
    const ask = async (chain: ChainBuilder) => {
        const [entry] = chain.build([{ model: 'deep', keys: [KEY] }] as never);
        let text = '';
        for await (const event of entry!.provider.stream({ model: 'deep', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [] })) {
            if (event.type === 'text') {
                text += event.delta;
            }
        }
        return text;
    };
    const hooks = (at: string) => ({ onHeaders: () => undefined, onResult: () => undefined, onAttempt: () => undefined, trialUrl: () => at }) as never;

    it('is asked at the address the site names', async () => {
        const urls: string[] = [];
        vi.stubGlobal('fetch', async (url: string) => {
            urls.push(String(url));
            return new Response(SSE, { headers: { 'content-type': 'text/event-stream' } });
        });
        expect(await ask(new ChainBuilder(hooks(WORKER)))).toBe('ok');
        expect(urls[0]).toMatch(/^https:\/\/fac-trial\.example\.workers\.dev\/v1\//);
    });

    it('falls back to the site when the new address cannot answer, so a bad day there is no outage', async () => {
        const urls: string[] = [];
        vi.stubGlobal('fetch', async (url: string) => {
            urls.push(String(url));
            if (String(url).startsWith(WORKER)) {
                return new Response('Worker exceeded CPU time limit', { status: 503 });
            }
            return new Response(SSE, { headers: { 'content-type': 'text/event-stream' } });
        });
        expect(await ask(new ChainBuilder(hooks(WORKER)))).toBe('ok');
        expect(urls.map((u) => new URL(u).hostname)).toEqual(['fac-trial.example.workers.dev', 'brain-rho-roan.vercel.app']);
    });

    it('passes on an answer from the trial itself, such as the day used up, without asking the site again', async () => {
        const urls: string[] = [];
        vi.stubGlobal('fetch', async (url: string) => {
            urls.push(String(url));
            return new Response(JSON.stringify({ error: { message: "today's allowance is used up", code: 'trial_daily_limit' } }), { status: 429, headers: { 'content-type': 'application/json' } });
        });
        await expect(ask(new ChainBuilder(hooks(WORKER)))).rejects.toThrow();
        expect(urls.length).toBe(1);
    });
});

describe('when the trial at another address fails, and when it answers', () => {
    afterEach(() => vi.unstubAllGlobals());
    const KEY = { id: 'trial', provider: 'trial', label: 'FreeAgentCoder free trial', secret: 'fact_0f8fad5b-d9cb-469f-a165-70867728950e' };
    const WORKER = 'https://fac-trial.example.workers.dev/v1';
    const SSE = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
    const hosts = async (first: Response): Promise<string[]> => {
        const seen: string[] = [];
        vi.stubGlobal('fetch', async (url: string) => {
            seen.push(new URL(String(url)).hostname);
            return String(url).startsWith(WORKER) ? first.clone() : new Response(SSE, { headers: { 'content-type': 'text/event-stream' } });
        });
        const chain = new ChainBuilder({ onHeaders: () => undefined, onResult: () => undefined, onAttempt: () => undefined, trialUrl: () => WORKER } as never);
        const [entry] = chain.build([{ model: 'deep', keys: [KEY] }] as never);
        try {
            for await (const _event of entry!.provider.stream({ model: 'deep', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [] })) {
                // drain
            }
        } catch {
            // an answer from the trial is passed on as an error
        }
        return seen;
    };

    it("goes to the site on Cloudflare's own refusals: its CPU limit, a crash, its daily limit", async () => {
        for (const [status, text] of [[503, 'error code: 1102'], [500, 'error code: 1101'], [429, 'error code: 1027']] as const) {
            expect(await hosts(new Response(text, { status })), text).toEqual(['fac-trial.example.workers.dev', 'brain-rho-roan.vercel.app']);
        }
    });

    it("does not ask the site again when the trial itself answers that no model is free: it would only repeat the same pool", async () => {
        const busy = new Response(JSON.stringify({ error: { message: 'The free trial has no model available right now. Try again in a minute, or add your own free key.', code: 'trial_unavailable' } }), { status: 503, headers: { 'content-type': 'application/json' } });
        expect(await hosts(busy)).toEqual(['fac-trial.example.workers.dev']);
    });
});

describe('a request that falls back from the configured trial address', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('is marked as a fallback for the site to count, and still carries the current task', async () => {
        const seen: { host: string; fallback: string | null; why: string | null; task: string | null }[] = [];
        vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
            const headers = new Headers(init.headers);
            seen.push({ host: new URL(String(url)).hostname, fallback: headers.get('x-fac-fallback'), why: headers.get('x-fac-fallback-why'), task: headers.get('x-fac-task') });
            return String(url).includes('workers.dev')
                ? new Response('error code: 1102', { status: 503 })
                : new Response('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
        });
        startTrialTask('task-fallback-42');
        const chain = new ChainBuilder({ onHeaders: () => undefined, onResult: () => undefined, onAttempt: () => undefined, trialUrl: () => 'https://fac-trial.example.workers.dev/v1' } as never);
        const [entry] = chain.build([{ model: 'deep', keys: [{ id: 'trial', provider: 'trial', label: 'FreeAgentCoder free trial', secret: 'fact_0f8fad5b-d9cb-469f-a165-70867728950e' }] }] as never);
        for await (const _event of entry!.provider.stream({ model: 'deep', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [] })) {
            // drain
        }
        expect(seen).toEqual([
            { host: 'fac-trial.example.workers.dev', fallback: null, why: null, task: 'task-fallback-42' },
            { host: 'brain-rho-roan.vercel.app', fallback: '1', why: 'cf-1102', task: 'task-fallback-42' },
        ]);
    });

    it('says why it fell back, in a word the admin can count', () => {
        const err = (message: string, kind: 'server' | 'network' = 'server', status?: number) => new ProviderError(message, kind, { status });
        expect(fallbackWhy(err('Cloudflare could not answer this request (calls); asking the site instead.', 'server', 502))).toBe('worker-calls');
        expect(fallbackWhy(err('error code: 1102', 'server', 503))).toBe('cf-1102');
        expect(fallbackWhy(err('<title>Worker threw exception | x</title> ... Error 1101 Ray ID', 'server', 500))).toBe('cf-1101');
        expect(fallbackWhy(err('<span class="cf-error-code">1027</span>', 'server', 429))).toBe('cf-1027');
        expect(fallbackWhy(err('fetch failed', 'network'))).toBe('network');
        expect(fallbackWhy(err('Bad gateway', 'server', 502))).toBe('http-502');
        expect(fallbackWhy(new Error('?'))).toBe('error');
    });
});

describe('a configured trial address that keeps failing', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });
    const KEY = { id: 'trial', provider: 'trial', label: 'FreeAgentCoder free trial', secret: 'fact_0f8fad5b-d9cb-469f-a165-70867728950e' };
    const WORKER = 'https://fac-trial.example.workers.dev/v1';
    const SSE = 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';

    it(`is set aside after ${SET_ASIDE_AFTER} failures in a row, so no request waits on it, and is back by itself once mended`, async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        let workerUp = false;
        const seen: string[] = [];
        vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
            const atWorker = String(url).startsWith(WORKER);
            seen.push(atWorker ? 'worker' : `site:${new Headers(init.headers).get('x-fac-fallback-why')}`);
            return atWorker && !workerUp ? new Response('error code: 1101', { status: 500 }) : new Response(SSE, { headers: { 'content-type': 'text/event-stream' } });
        });
        const chain = new ChainBuilder({ onHeaders: () => undefined, onResult: () => undefined, onAttempt: () => undefined, trialUrl: () => WORKER } as never);
        const ask = async () => {
            const [entry] = chain.build([{ model: 'deep', keys: [KEY] }] as never);
            for await (const _event of entry!.provider.stream({ model: 'deep', system: '', messages: [{ role: 'user', content: 'hi' }], tools: [] })) {
                // drain
            }
        };
        for (let i = 0; i < SET_ASIDE_AFTER; i++) {
            await ask();
        }
        expect(seen).toEqual(Array.from({ length: SET_ASIDE_AFTER }, () => ['worker', 'site:cf-1101']).flat());
        seen.length = 0;
        await ask();
        expect(seen).toEqual(['site:set-aside']);

        // Still down after ten minutes: one try, and set aside again at once.
        seen.length = 0;
        vi.setSystemTime(Date.now() + SET_ASIDE_MS);
        await ask();
        await ask();
        expect(seen).toEqual(['worker', 'site:cf-1101', 'site:set-aside']);

        // Mended: the next try after ten minutes answers, and it stays in use.
        seen.length = 0;
        workerUp = true;
        vi.setSystemTime(Date.now() + SET_ASIDE_MS);
        await ask();
        await ask();
        expect(seen).toEqual(['worker', 'worker']);
    });

    it('does not count slow models against the place, and sets it aside for minutes, not ten (21 Nov: 191 of 211 fallbacks)', () => {
        const slow = new ProviderError('trial: no reply from the model in 60s', 'network', { provider: 'trial', overloaded: true });
        expect(placeFailed(slow)).toBe(false);
        expect(placeFailed(new ProviderError('trial: fetch failed', 'network', { provider: 'trial' }))).toBe(true);
        expect(placeFailed(new ProviderError('error code: 1102', 'server', { status: 500 }))).toBe(true);
        expect(placeFailed(new ProviderError('The free trial could not get an answer (no model answered)', 'server', { status: 502 }))).toBe(false);
        expect(SET_ASIDE_MS).toBe(3 * 60_000);
    });

    it('is not set aside by answers from the trial itself, nor by a failure now and then', () => {
        let now = 0;
        const place = new PlaceHealth(() => now);
        place.failed();
        place.failed();
        place.answered();
        place.failed();
        place.failed();
        expect(place.usable()).toBe(true);
        place.failed();
        expect(place.usable()).toBe(false);
        now += SET_ASIDE_MS;
        expect(place.usable()).toBe(true);
    });
});
