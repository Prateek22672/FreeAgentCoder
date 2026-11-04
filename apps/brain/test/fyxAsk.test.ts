import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { chargeFyxAsk, fyxAskAllowance, fyxAskStats, isFyxAsk, noteFyxAsk } = await import('../lib/fyxAsk');
const { allowance, charge, DEFAULT_EXT_TRIAL } = await import('../lib/extTrial');
const { fyxCap } = await import('../lib/capacity');

const settings = { ...DEFAULT_EXT_TRIAL, fyxAsksForEveryone: 1_000_000 };
const person = () => ({ install: crypto.randomUUID(), address: crypto.randomUUID() });

describe('Fyx’s own quota', () => {
    it('gives each person their asks, then says so', async () => {
        const { install, address } = person();
        const few = { ...settings, fyxAsksPerPerson: 3 };
        expect((await fyxAskAllowance(install, address, few)).requestsLeft).toBe(3);
        for (let i = 0; i < 3; i++) await chargeFyxAsk(install, address, 1_900, 'groq');
        const out = await fyxAskAllowance(install, address, few);
        expect(out.ok).toBe(false);
        expect(out.code).toBe('trial_daily_limit');
        expect(out.reason).toMatch(/today/);
    });

    it('stops at the tokens too, so one huge ask cannot run on', async () => {
        const { install, address } = person();
        await chargeFyxAsk(install, address, settings.fyxTokensPerPerson, 'groq');
        expect((await fyxAskAllowance(install, address, settings)).ok).toBe(false);
    });

    it('a fresh install id on the same network does not go on for ever', async () => {
        const address = crypto.randomUUID();
        const few = { ...settings, fyxAsksPerPerson: 2 };
        for (let i = 0; i < 6; i++) await chargeFyxAsk(crypto.randomUUID(), address, 100, 'groq');
        expect((await fyxAskAllowance(crypto.randomUUID(), address, few)).ok).toBe(false);
    });

    it('never touches the coding allowance, and coding never touches it', async () => {
        const { install, address } = person();
        const before = await allowance(install, address, settings);
        await chargeFyxAsk(install, address, 1_900, 'groq');
        const after = await allowance(install, address, settings);
        expect(after.requestsLeft).toBe(before.requestsLeft);
        expect(after.tokensLeft).toBe(before.tokensLeft);

        const fyxBefore = await fyxAskAllowance(install, address, settings);
        await charge(install, address, 18_000, 'gemini');
        const fyxAfter = await fyxAskAllowance(install, address, settings);
        expect(fyxAfter.requestsLeft).toBe(fyxBefore.requestsLeft);
        expect(fyxAfter.tokensLeft).toBe(fyxBefore.tokensLeft);
    });

    it('can be turned off from the admin, by itself', async () => {
        const { install, address } = person();
        const out = await fyxAskAllowance(install, address, { ...settings, fyxAsksPerPerson: 0 });
        expect(out.ok).toBe(false);
        expect(out.code).toBe('trial_off');
    });

    it('shows on the admin page: people, asks and tokens', async () => {
        const { install, address } = person();
        const [before] = await fyxAskStats(1);
        await chargeFyxAsk(install, address, 1_900, 'groq');
        await noteFyxAsk('refused_limit', install);
        const [now] = await fyxAskStats(1);
        expect(now!.asks).toBe(before!.asks + 1);
        expect(now!.tokens).toBe(before!.tokens + 1_900);
        expect(now!.refused).toBe(before!.refused + 1);
        expect(now!.people).toBe(before!.people + 1);
    });

    it('only the desktop assistant counts here', () => {
        expect(isFyxAsk(new Request('http://x/', { headers: { 'x-fac-speed': 'instant' } }))).toBe(true);
        expect(isFyxAsk(new Request('http://x/'))).toBe(false);
    });

    it('the cap for everyone follows the keys that answer these asks', () => {
        const capacity = { providers: [{ provider: 'groq', keys: 10, perKey: 100, source: 'published' as const, requests: 1000 }], quick: { keys: 20, perKey: 500, requests: 10_000 }, requests: 1000, tokensPerRequest: 18_000, tokens: 0, cap: 700 };
        expect(fyxCap(capacity)).toBe(4_000 + 1_000);
        expect(fyxCap({ ...capacity, providers: [], quick: { keys: 0, perKey: 500, requests: 0 } })).toBe(0);
    });
});
