import { describe, expect, it, vi } from 'vitest';
import { CAP_SHARE, dayPlan, planCapacity, trialAverages, type CapacityKey } from '../lib/capacity';

vi.mock('server-only', () => ({}));

const { allowance, charge, DEFAULT_EXT_TRIAL } = await import('../lib/extTrial');
const { dailyQuota, restSeconds } = await import('../lib/keypool');

const key = (provider: string, more: Partial<CapacityKey> = {}): CapacityKey => ({ provider, enabled: true, unusable: false, ...more });

describe('what the keys can answer in a day', () => {
    it('plans with published figures, what Google’s users report, and what the keys did, never a guess', () => {
        const capacity = planCapacity(
            [
                key('gemini'),
                key('gemini'),
                // Two NVIDIA keys have answered on their best days; a third has had nothing asked of it.
                key('nvidia', { best: 155 }),
                key('nvidia', { full: 320 }),
                key('nvidia'),
                key('groq'),
                key('openrouter'),
                key('openrouter', { limits: ['Free models: 1,000 requests a day (credits bought)'] }),
                key('gemini', { unusable: true }),
                key('nvidia', { enabled: false }),
                key('openai'),
                key('mistral'),
                key('pexels'),
            ],
            18_000,
        );
        const by = Object.fromEntries(capacity.providers.map((p) => [p.provider, p]));
        // Google publishes none now: the 20 a day its free keys are reported to get, for each of the two Flash models a key runs.
        expect(by.gemini).toMatchObject({ keys: 2, perKey: 40, requests: 80, source: 'reported' });
        // Quick steps on Flash-Lite have their own day, counted apart and not in the cap.
        expect(capacity.quick).toEqual({ keys: 2, perKey: 500, requests: 1_000 });
        // NVIDIA publishes only a minute limit: its best days (155, 320), and the unasked key the lowest of those.
        expect(by.nvidia).toMatchObject({ keys: 3, requests: 155 + 320 + 155, source: 'measured' });
        // Groq runs out of its 200,000 tokens a day long before its 1,000 requests at 18K a request.
        expect(by.groq).toMatchObject({ perKey: 11, requests: 11, source: 'published' });
        expect(by.openrouter!.requests).toBe(1_050);
        for (const left of ['openai', 'mistral', 'pexels']) expect(by[left]).toBeUndefined();
        expect(capacity.requests).toBe(80 + 630 + 11 + 1_050);
        expect(CAP_SHARE).toBe(0.8);
        expect(capacity.cap).toBe(Math.floor(capacity.requests * 0.8));
        expect(capacity.tokens).toBe(capacity.requests * 18_000);
        // Biggest first.
        expect(capacity.providers[0]!.provider).toBe('openrouter');
    });

    it('lets what a key really answered replace a published figure that is lower, and counts nothing for a provider it has seen nothing from', () => {
        // A Gemini key that has answered 60 in a day is not planned at 20.
        expect(planCapacity([key('gemini', { best: 60 })]).providers[0]).toMatchObject({ requests: 60, source: 'measured' });
        // NVIDIA with nothing answered yet, and a custom provider with nothing: nothing is promised.
        expect(planCapacity([key('nvidia'), key('custom')]).requests).toBe(0);
    });

    it('counts nothing for a key whose provider allows it no requests', () => {
        expect(planCapacity([key('mistral', { limits: ['0 of 0 req a minute left'] }), key('nvidia', { best: 100 })]).providers.map((p) => p.provider)).toEqual(['nvidia']);
        expect(planCapacity([key('nvidia', { best: 100, limits: ['0 of 0 req a minute left'] })]).requests).toBe(0);
    });

    it('ignores a measured day too small to be a key’s allowance', () => {
        expect(planCapacity([key('gemini', { best: 3 })]).providers[0]).toMatchObject({ perKey: 40, source: 'reported' });
    });

    it('takes the request size and use per person from the week, with defaults for a quiet pool', () => {
        expect(trialAverages([{ requests: 122, tokens: 2_226_422, installs: 6 }])).toEqual({ tokensPerRequest: 18_249, requestsPerPerson: 20 });
        expect(trialAverages([{ requests: 3, tokens: 90_000, installs: 1 }])).toEqual({ tokensPerRequest: 18_000, requestsPerPerson: 0 });
    });
});

describe('how long a key rests after a limit', () => {
    // Gemini's minute limit, shaped as it comes back: "Quota exceeded" first, which minute is said further on.
    const minute =
        '[{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.\\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 10, model: gemini-3.8-flash\\nPlease retry in 41.2s.","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]},{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"41s"}]}}]';
    const day = minute.replace('PerMinute', 'PerDay').replace('limit: 10', 'limit: 250');

    it('rests a Gemini key for the minute it said, not until midnight', () => {
        expect(dailyQuota(minute)).toBe(false);
        expect(restSeconds(null, minute)).toBe(42);
    });

    it('still rests a key out for the day until the next UTC day', () => {
        const now = Date.UTC(2026, 9, 29, 20, 0, 0);
        expect(dailyQuota(day)).toBe(true);
        expect(restSeconds(null, day, now)).toBe(4 * 3600 + 5 * 60);
        expect(dailyQuota('You exceeded your current quota, please check your plan')).toBe(true);
    });
});

describe('a quiet day shares what others are not using', () => {
    const settings = { ...DEFAULT_EXT_TRIAL, requestsPerInstall: 2, tokensPerInstall: 1_000_000, requestsPerAddress: 1_000, bonusTokens: 0, finishRequests: 0, quietTimes: 2 };

    it('lets a person go to twice the allowance while under half the cap is used, and back to the allowance once the day is busy', async () => {
        const install = '33333333-3333-4333-8333-333333333333';
        const quiet = { ...settings, dailyCap: 1_000 };
        for (let i = 0; i < 4; i++) {
            const allowed = await allowance(install, 'addr-q', quiet);
            expect(allowed).toMatchObject({ ok: true, limit: 4 });
            await charge(install, 'addr-q', 1_000, 'nvidia');
        }
        expect((await allowance(install, 'addr-q', quiet)).ok).toBe(false);
        // The same four requests on a busy day (half of a cap of 8 used): the allowance of 2 is long spent.
        const busy = await allowance('44444444-4444-4444-8444-444444444444', 'addr-b', { ...settings, dailyCap: 8 });
        expect(busy).toMatchObject({ ok: true, limit: 2 });
    });
});

describe('the day’s table', () => {
    it('splits what the keys can answer into what the trial keeps, what is used and left, and what is held back', () => {
        const capacity = planCapacity([key('nvidia', { best: 500 }), key('nvidia', { best: 500 }), key('gemini'), key('openrouter')], 20_000);
        // nvidia 1,000, gemini 40, openrouter 50: 1,090 requests, of which a cap of 545 keeps half.
        const plan = dayPlan(capacity, 545, { nvidia: 300, gemini: 5 });
        const by = Object.fromEntries(plan.rows.map((r) => [r.provider, r]));
        expect(by.nvidia).toMatchObject({ requests: 1_000, tokens: 20_000_000, kept: 500, used: 300, left: 200, heldBack: 500 });
        expect(by.gemini).toMatchObject({ requests: 40, kept: 20, used: 5, left: 15, heldBack: 20 });
        expect(plan.total).toMatchObject({ keys: 4, requests: 1_090, kept: 545, used: 305, left: 240, heldBack: 545 });
        // A cap above what the keys can answer keeps all of it and holds nothing back.
        expect(dayPlan(capacity, 99_999, {}).total).toMatchObject({ kept: 1_090, heldBack: 0, left: 1_090 });
    });
});
