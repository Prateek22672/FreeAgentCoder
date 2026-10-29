import { describe, expect, it } from 'vitest';
import { nextSpeed, quickFirst, slowProviders, type Speed } from './speed';

const now = 1_000_000_000;

describe('provider speed', () => {
    it('averages small requests only, the newest weighing most', () => {
        let gemini: Speed | undefined;
        gemini = nextSpeed(gemini, { ms: 25_000, inputTokens: 300 }, now);
        gemini = nextSpeed(gemini, { ms: 18_000, inputTokens: 400 }, now + 1);
        expect(gemini).toEqual({ ms: 22_200, calls: 2, at: now + 1 });
        // A 30K-token build step takes long by nature: it does not count.
        expect(nextSpeed(gemini, { ms: 60_000, inputTokens: 30_000 }, now + 2)).toBe(gemini);
    });

    it('calls a provider slow after two slow answers, not one', () => {
        const once = { gemini: nextSpeed(undefined, { ms: 25_000, inputTokens: 300 }, now)! };
        expect(slowProviders(once, now).size).toBe(0);
        const twice = { gemini: nextSpeed(once.gemini, { ms: 18_000, inputTokens: 300 }, now)!, nvidia: { ms: 4_200, calls: 3, at: now } };
        expect([...slowProviders(twice, now)]).toEqual(['gemini']);
    });

    it('trusts a provider again once it is quick, and forgets a slow spell after six hours', () => {
        let gemini: Speed | undefined = { ms: 22_000, calls: 2, at: now };
        for (let i = 0; i < 4; i++) {
            gemini = nextSpeed(gemini, { ms: 1_500, inputTokens: 500 }, now + i);
        }
        expect(gemini!.ms).toBeLessThan(10_000);
        expect(slowProviders({ gemini: { ms: 22_000, calls: 5, at: now } }, now + 7 * 3_600_000).size).toBe(0);
    });

    it('moves slow providers after the quick ones but ahead of the backups, keeping each group in order', () => {
        const backups = new Set(['openrouter', 'trial']);
        expect(quickFirst(['gemini', 'groq', 'nvidia', 'openrouter', 'trial'], new Set(['gemini']), backups)).toEqual(['groq', 'nvidia', 'gemini', 'openrouter', 'trial']);
        expect(quickFirst(['gemini', 'openrouter'], new Set(['gemini']), backups)).toEqual(['gemini', 'openrouter']);
        expect(quickFirst(['gemini', 'groq'], new Set())).toEqual(['gemini', 'groq']);
    });
});
