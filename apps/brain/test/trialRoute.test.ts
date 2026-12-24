import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { holdReason, trialAddressNow, trialMonitor, HOLD_MIN_FALLBACKS } = await import('../lib/trialRoute');
const { extTrialStats, noteFallback, noteWorkerError, readExtTrialSettings, writeExtTrialSettings } = await import('../lib/extTrial');

const live = { state: 'live' as const, checkedAt: 1 };
const down = { state: 'down' as const, detail: 'it did not answer within 6 seconds', checkedAt: 1 };
const recent = (cloudflare: number, fallbacks: number, asides = 0) => ({ since: 0, cloudflare, vercel: 0, fallbacks, asides, errors: 0 });
const ADDRESS = 'https://freeagentcoder-trial.example.workers.dev/v1';

async function setAddress(trialUrl: string): Promise<void> {
    expect(await writeExtTrialSettings({ ...(await readExtTrialSettings()), trialUrl })).toBeUndefined();
}

describe('the self-healing rule: when extensions are kept off Cloudflare', () => {
    it('holds back an unhealthy Worker, and a busy one only when much of the last hour fell back', () => {
        expect(holdReason(live, recent(100, 2))).toBeUndefined();
        expect(holdReason(down, recent(100, 0))).toMatch(/not healthy: it did not answer/);
        expect(holdReason(live, recent(20, HOLD_MIN_FALLBACKS))).toMatch(/10 of 30 requests/);
        // 10 Nov: 3 CPU-limit errors, then 67 requests one extension sent here while it had set Cloudflare aside.
        expect(holdReason(live, recent(128, 70, 67))).toBeUndefined();
        expect(holdReason(live, recent(20, 40, 25))).toMatch(/15 of 35 requests sent to Cloudflare in the last hour or two failed there/);
        // A few failures are each answered by the site anyway: not reason enough to move everyone.
        expect(holdReason(live, recent(0, HOLD_MIN_FALLBACKS - 1))).toBeUndefined();
        expect(holdReason(live, recent(90, HOLD_MIN_FALLBACKS))).toBeUndefined();
    });
});

describe('the admin monitor and the address handed to extensions', () => {
    it('is off with no address, live when it is set and healthy, and held while it is not healthy', async () => {
        await setAddress('');
        expect((await trialMonitor(async () => live)).state).toBe('off');
        await setAddress(ADDRESS);
        const now = await trialMonitor(async () => live);
        expect(now.state).toBe('live');
        expect(now.address).toBe(ADDRESS);
        const sick = await trialMonitor(async () => down);
        expect(sick.state).toBe('held');
        expect(sick.why).toMatch(/not healthy/);
    });

    it('hands the address to extensions only while live, and holds it back once too much falls back', async () => {
        const realFetch = globalThis.fetch;
        globalThis.fetch = (async () => new Response(JSON.stringify({ ok: true, store: true, keys: true }))) as typeof fetch;
        const shared = globalThis as unknown as { __trialRoute?: unknown };
        try {
            shared.__trialRoute = undefined;
            expect(await trialAddressNow()).toBe(ADDRESS);
            for (let i = 0; i < HOLD_MIN_FALLBACKS; i++) await noteFallback();
            const busy = await trialMonitor(async () => live);
            expect(busy.state).toBe('held');
            expect(busy.window.fallbacks).toBe(HOLD_MIN_FALLBACKS);
            shared.__trialRoute = undefined;
            expect(await trialAddressNow()).toBeUndefined();
            // Requests sent here while an extension had set Cloudflare aside are counted apart, by the hour too.
            await noteFallback('set-aside');
            expect((await trialMonitor(async () => live)).window.asides).toBe(1);
            // Big requests handed over on purpose are not failures either.
            await noteFallback('worker-big');
            expect((await trialMonitor(async () => live)).window.asides).toBe(2);
        } finally {
            globalThis.fetch = realFetch;
            shared.__trialRoute = undefined;
        }
    });

    it('shows why the Worker failed: today by reason, and the last error with its time', async () => {
        await noteWorkerError('calls');
        await noteWorkerError('calls');
        await noteWorkerError('network');
        const [today] = await extTrialStats(1);
        expect(today!.via.errors).toBe(3);
        expect(today!.via.why).toEqual({ calls: 2, network: 1 });
        const monitor = await trialMonitor(async () => live);
        expect(monitor.lastError?.kind).toBe('network');
        expect(monitor.window.errors).toBe(3);
    });
});
