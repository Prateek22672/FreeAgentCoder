import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { forecast, insights, type InsightDay, type InsightInput, type InsightKey } from '../lib/insights';

const day = (i: number, over: Partial<InsightDay> = {}): InsightDay => ({
    day: `2026-10-${String(17 - i).padStart(2, '0')}`,
    installs: 0,
    newInstalls: 0,
    requests: 0,
    tokens: 0,
    reachedLimit: 0,
    refusedLimit: 0,
    refusedClosed: 0,
    failed: 0,
    bonuses: 0,
    providers: {},
    ...over,
});
const key = (provider: string, over: Partial<InsightKey> = {}): InsightKey => ({ provider, label: provider, enabled: true, benched: false, state: 'ok', okToday: 0, failedToday: 0, ...over });
const base = (over: Partial<InsightInput> = {}): InsightInput => ({
    pool: ['gemini', 'groq', 'nvidia', 'openrouter', 'mistral', 'pexels', 'pixabay'].map((p) => key(p)),
    trialDays: Array.from({ length: 14 }, (_, i) => day(i)),
    trial: { enabled: true, dailyCap: 975, requestsPerInstall: 26, bonusesPerDay: 300, bonusTokens: 300_000 },
    active: { today: 3, week: 10, month: 20 },
    daily: [],
    failures: [],
    models: [],
    events: [],
    scoreTrend: [],
    storeDurable: true,
    ...over,
});
const ids = (input: InsightInput) => insights(input).map((x) => x.id);

describe('admin insights', () => {
    it('says nothing when the pool is complete and nothing is wrong', () => {
        expect(insights(base())).toEqual([]);
    });

    it('suggests the free providers missing from the pool, with their signup pages, and a photo key', () => {
        const out = insights(base({ pool: [key('gemini'), key('custom', { label: 'xKiro', first: true })], signup: { groq: 'https://console.groq.com/keys' }, published: { groq: '1,000 requests a day' } }));
        const missing = out.find((x) => x.id === 'missing-providers')!;
        expect(missing.title).toContain('Groq, NVIDIA, OpenRouter');
        expect(missing.title).not.toContain('Mistral');
        expect(missing.detail).toContain('Groq: 1,000 requests a day');
        expect(missing.links).toEqual([{ label: 'Get a Groq key', href: 'https://console.groq.com/keys' }]);
        expect(out.find((x) => x.id === 'photos')?.severity).toBe('act');
    });

    it('asks for a second photo provider when there is only one', () => {
        const pool = base().pool.filter((k) => k.provider !== 'pixabay');
        expect(insights(base({ pool })).find((x) => x.id === 'photos-backup')?.title).toBe('Add Pixabay as a backup for pictures');
    });

    it('flags rejected keys and a pool with no working model key first', () => {
        const out = insights(base({ pool: [key('gemini', { state: 'invalid', label: 'Main Gemini' }), key('pexels')] }));
        expect(out[0]!.severity).toBe('act');
        expect(out.map((x) => x.id)).toEqual(expect.arrayContaining(['invalid', 'no-model-keys', 'missing-providers']));
        expect(out.find((x) => x.id === 'invalid')!.detail).toBe('Main Gemini (Google Gemini)');
    });

    it('acts when the daily cap turned people away, and on a high failure rate naming the provider', () => {
        const now = Date.UTC(2026, 9, 17);
        const trialDays = Array.from({ length: 14 }, (_, i) => day(i, i < 2 ? { requests: 975, refusedClosed: 40, failed: 120 } : {}));
        const events = Array.from({ length: 5 }, (_, i) => ({ source: 'trial:groq', level: 'warn', at: now - i * 1000 }));
        const out = insights(base({ trialDays, events, now }));
        expect(out.find((x) => x.id === 'cap-ran-out')?.title).toBe('The shared daily cap ran out on 2 of the last 7 days');
        expect(out.find((x) => x.id === 'trial-failures')?.detail).toContain('Groq (5)');
    });

    it('forecasts from the number of people, and acts when more of them will pass the cap within two weeks', () => {
        const trialDays = Array.from({ length: 14 }, (_, i) => day(i, { requests: i < 7 ? 600 : 300, installs: i < 7 ? 20 : 10, newInstalls: i < 7 ? 20 : 10 }));
        const f = forecast(trialDays);
        expect(f.growth).toBe(1);
        expect(f.peopleGrowth).toBe(1);
        expect(f.inTwoWeeks).toBe(2400);
        const growth = insights(base({ trialDays })).find((x) => x.id === 'growth')!;
        expect(growth.severity).toBe('act');
        expect(growth.detail).toContain('past the cap of 975');
    });

    it('does not ask for keys when the same people simply use more', () => {
        // As on the real page: requests up 172%, people down.
        const trialDays = Array.from({ length: 14 }, (_, i) => day(i, { requests: i < 7 ? 1888 : 694, installs: i < 7 ? 23 : 29 }));
        const f = forecast(trialDays);
        expect(f.inTwoWeeks).toBeLessThan(1888);
        const growth = insights(base({ trialDays })).find((x) => x.id === 'growth')!;
        expect(growth.severity).toBe('watch');
        expect(growth.title).toContain('from no more people');
        expect(growth.detail).toContain('No new keys are needed');
    });

    it('calls out weak models and the best one from 20+ tasks only', () => {
        const models = [
            { tier: 'deep', provider: 'groq', model: 'weak-model', tasks: 30, completed: 12 },
            { tier: 'deep', provider: 'custom', model: 'qwen3.8-max', tasks: 40, completed: 36 },
            { tier: 'fast', provider: 'gemini', model: 'too-few', tasks: 5, completed: 0 },
        ];
        const out = insights(base({ models }));
        expect(out.find((x) => x.id.startsWith('model-'))?.title).toBe('weak-model finishes only 40% of its deep tasks');
        expect(out.find((x) => x.id === 'best-model')?.title).toBe('Best model so far: qwen3.8-max');
        expect(ids(base({ models }))).not.toContain('model-fast-gemini-too-few');
    });

    it('sees a key marked "use first" that has used up today as working as intended', () => {
        const pool = [...base().pool, key('custom', { label: 'xKiro', first: true, resting: true })];
        expect(insights(base({ pool })).find((x) => x.id === 'first-used-up')?.severity).toBe('good');
    });

    it('ranks act before watch before good', () => {
        const out = insights(base({ storeDurable: false, pool: base().pool.filter((k) => k.provider !== 'pixabay'), active: { today: 0, week: 0, month: 0 } }));
        const order = out.map((x) => x.severity);
        expect(order).toEqual([...order].sort((a, b) => ['act', 'watch', 'good'].indexOf(a) - ['act', 'watch', 'good'].indexOf(b)));
        expect(out[0]!.id).toBe('store');
    });
});

describe('the most common reason tasks stop', () => {
    it('groups the kinds of a pause 0.6.9 reports under their cause, and names each kind', () => {
        const out = insights(
            base({
                failures: [
                    { cause: 'token-limit', times: 30 },
                    { cause: 'token-limit:no-progress', times: 12 },
                    { cause: 'token-limit:countdown', times: 5 },
                    { cause: 'model-error', times: 20 },
                ],
            }),
        );
        const top = out.find((x) => x.id === 'top-failure');
        expect(top?.title).toBe('Most common reason tasks stop: token-limit');
        expect(top?.detail).toContain('70% of reported stops (47 times)');
        expect(top?.detail).toContain('paused with no progress 12, new request typed over the automatic continue 5');
    });
});

describe('keys with no plan', () => {
    it('says a Mistral key needs billing, and is not read as a bad key', async () => {
        const { zeroAllowance } = await import('../lib/keyhealth');
        // What a Mistral workspace with no plan answers: a limit of zero, not a limit used up.
        expect(zeroAllowance(new Headers({ 'x-ratelimit-limit-req-minute': '0', 'x-ratelimit-remaining-req-minute': '0' }))).toBe(true);
        expect(zeroAllowance(new Headers({ 'x-ratelimit-limit-req-minute': '60', 'x-ratelimit-remaining-req-minute': '0' }))).toBe(false);
        const pool = [...base().pool, key('mistral', { label: 'm1', state: 'invalid', noPlan: true })];
        const out = insights(base({ pool }));
        expect(out.find((x) => x.id === 'no-plan')?.detail).toContain('needs billing');
        expect(out.map((x) => x.id)).not.toContain('invalid');
    });
});
