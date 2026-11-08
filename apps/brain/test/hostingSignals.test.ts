import { describe, expect, it } from 'vitest';
import type { ExtTrialDay } from '../lib/extTrial';
import { CLOUDFLARE_DAILY, hostingSignals, overall } from '../lib/hostingSignals';
import type { TrialMonitor } from '../lib/trialRoute';

const NOW = Date.UTC(2026, 10, 8, 6, 0);
const ADDRESS = 'https://freeagentcoder-trial.example.workers.dev/v1';
const window = { since: NOW - 3_600_000, cloudflare: 0, vercel: 0, fallbacks: 0, errors: 0 };
const live: TrialMonitor = { state: 'live', address: ADDRESS, health: { state: 'live', checkedAt: NOW }, window, capAt: NOW - 4 * 60_000, capBy: 'cloudflare' };
const day = (via: Partial<ExtTrialDay['via']>): ExtTrialDay =>
    ({ day: '2026-11-08', requests: (via.cloudflare ?? 0) + (via.vercel ?? 0), via: { cloudflare: 0, vercel: 0, fallbacks: 0, fellBack: {}, errors: 0, why: {}, ...via } }) as ExtTrialDay;
const levelOf = (signals: ReturnType<typeof hostingSignals>, key: string) => signals.find((s) => s.key === key)?.level;

describe('the Hosting page judges the numbers by itself', () => {
    it('says all good when Cloudflare is live, healthy, carries most of the trial and nothing fell back', () => {
        const signals = hostingSignals(live, day({ cloudflare: 800, vercel: 200 }), NOW);
        expect(overall(signals)).toBe('ok');
        expect(signals.every((s) => s.action === 'Nothing to do.')).toBe(true);
    });

    it('asks for the address while Cloudflare is off, and says nothing of its timer or allowance', () => {
        const signals = hostingSignals({ state: 'off', window }, day({ vercel: 50 }), NOW);
        expect(levelOf(signals, 'route')).toBe('watch');
        expect(signals.map((s) => s.key)).toEqual(['route']);
    });

    it('calls for action when Cloudflare is not healthy, and says where to look', () => {
        const down: TrialMonitor = { ...live, state: 'held', why: 'Cloudflare is not healthy', health: { state: 'down', detail: 'it cannot unlock the pool’s keys', checkedAt: NOW } };
        const signals = hostingSignals(down, day({ cloudflare: 10 }), NOW);
        expect(levelOf(signals, 'route')).toBe('act');
        expect(signals[0]!.detail).toMatch(/cannot unlock the pool/);
        expect(signals[0]!.action).toMatch(/Logs/);
    });

    it('weighs fallbacks by their share, and names the top reasons', () => {
        expect(levelOf(hostingSignals(live, day({ cloudflare: 97, fallbacks: 3, fellBack: { 'cf-1101': 3 } }), NOW), 'fallbacks')).toBe('ok');
        const some = hostingSignals(live, day({ cloudflare: 12, fallbacks: 8, fellBack: { 'worker-calls': 6, network: 2 } }), NOW);
        expect(levelOf(some, 'fallbacks')).toBe('watch');
        expect(some.find((s) => s.key === 'fallbacks')!.detail).toMatch(/the Worker: too many calls in one request 6 · Cloudflare not reached 2/);
        expect(levelOf(hostingSignals(live, day({ cloudflare: 70, fallbacks: 30, fellBack: { 'cf-1102': 30 } }), NOW), 'fallbacks')).toBe('act');
    });

    it("notices when the cap's timer has stopped", () => {
        const stale = hostingSignals({ ...live, capAt: NOW - 45 * 60_000 }, day({ cloudflare: 10 }), NOW);
        expect(levelOf(stale, 'cap')).toBe('act');
        expect(stale.find((s) => s.key === 'cap')!.action).toMatch(/Triggers/);
        expect(levelOf(hostingSignals({ ...live, capAt: undefined }, day({}), NOW), 'cap')).toBe('watch');
    });

    it("warns as Cloudflare's free requests a day run low", () => {
        expect(levelOf(hostingSignals(live, day({ cloudflare: CLOUDFLARE_DAILY * 0.75 }), NOW), 'allowance')).toBe('watch');
        expect(levelOf(hostingSignals(live, day({ cloudflare: CLOUDFLARE_DAILY * 0.95 }), NOW), 'allowance')).toBe('act');
    });

    it('says why most of the trial is still on Vercel while people update', () => {
        const early = hostingSignals(live, day({ cloudflare: 20, vercel: 80 }), NOW);
        expect(levelOf(early, 'moved')).toBe('watch');
        expect(early.find((s) => s.key === 'moved')!.detail).toMatch(/only 0\.6\.8 and later move/);
    });

    it('says plainly when the state cannot be read', () => {
        const signals = hostingSignals(undefined, undefined, NOW);
        expect(overall(signals)).toBe('act');
    });
});
