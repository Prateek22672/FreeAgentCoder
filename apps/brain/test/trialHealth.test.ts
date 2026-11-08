import { describe, expect, it, vi } from 'vitest';
import { healthFromReport, workerHealth } from '../lib/trialHealth';

vi.mock('server-only', () => ({}));

describe("the admin's dot for the Cloudflare trial", () => {
    it('is green only when the Worker answers, reaches the storage and unlocks the keys', () => {
        expect(healthFromReport({ ok: true, store: true, keys: true }, 1).state).toBe('live');
        expect(healthFromReport({ ok: false, store: false, keys: true }, 1)).toEqual({ state: 'down', detail: 'it cannot reach this site’s storage', checkedAt: 1 });
        expect(healthFromReport({ ok: false, store: true, keys: false }, 1).detail).toBe('it cannot unlock the pool’s keys');
    });

    it('is red, with the reason, when the Worker errs or does not answer', async () => {
        const erring = (async () => new Response('error code: 1102', { status: 503 })) as unknown as typeof fetch;
        expect(await workerHealth('https://fac.example.workers.dev/v1', erring, 1)).toEqual({ state: 'down', detail: 'it answered HTTP 503', checkedAt: 1 });
        const silent = (async () => {
            throw new Error('timeout');
        }) as unknown as typeof fetch;
        expect((await workerHealth('https://fac.example.workers.dev/v1', silent, 1)).detail).toMatch(/did not answer/);
        let asked = '';
        const fine = (async (url: string) => {
            asked = url;
            return new Response(JSON.stringify({ ok: true, store: true, keys: true }));
        }) as unknown as typeof fetch;
        expect((await workerHealth('https://fac.example.workers.dev/v1', fine, 1)).state).toBe('live');
        expect(asked).toBe('https://fac.example.workers.dev/health');
    });
});

describe("the Worker's own health report", () => {
    it('says yes or no for the storage and the keys, nothing more, and works it out at most once a minute', async () => {
        const worker = await import('../worker/index');
        const first = await (await worker.health(1_000_000)).json();
        // In a test there is no storage connected and no key: both no.
        expect(first).toEqual({ ok: false, runtime: 'cloudflare', store: false, keys: false });
        expect(await (await worker.health(1_030_000)).json()).toEqual(first);
    });
});
