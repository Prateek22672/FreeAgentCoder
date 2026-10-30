import { describe, expect, it } from 'vitest';
import type { HealthEntry, KeyView, SettingsView } from '../../shared/protocol';
import { keyAdvice } from './keyAdvice';

const zero = { requests: 0, errors: 0, inputTokens: 0, outputTokens: 0 };
const key = (provider: string, id = provider): KeyView =>
    ({ id, provider, providerLabel: provider, label: id, last4: '0000', source: 'settings', enabled: true, status: 'active', today: zero, month: zero, window: zero }) as unknown as KeyView;
const entry = (provider: string, status: HealthEntry['status']): HealthEntry => ({ keyId: provider, keyLabel: provider, provider, providerLabel: provider, model: 'm', status, calls: 0, failures: 0 });
const view = (keys: KeyView[], tasks: number, avgTokens: number, entries: HealthEntry[] = []) =>
    ({
        keys,
        health: { roles: [{ id: 'complex', label: 'Complex tasks', description: '', status: 'ok', entries }], recoveredToday: 0, unresolvedToday: 0, checkedAt: 0 },
        overview: { efficiency: { tasks, completed: tasks, avgTokens, avgRequests: 10, avgDurationMs: 0, recoveries: 0 } },
    }) as unknown as Pick<SettingsView, 'keys' | 'health' | 'overview'>;

describe('keys for how someone works', () => {
    it('starts someone new with Gemini and Groq', () => {
        const advice = keyAdvice(view([], 0, 0));
        expect(advice.tips.map((t) => t.provider)).toEqual(['gemini', 'groq']);
        expect(advice.usage).toMatch(/^Start with these two/);
    });

    it('suggests NVIDIA and OpenRouter to someone whose builds outrun one provider’s daily limit, in their own numbers', () => {
        const advice = keyAdvice(view([key('gemini'), key('groq')], 42, 250_000));
        expect(advice.usage).toBe('About 6 tasks a day, 250K tokens each (about 1.5M a day).');
        expect(advice.tips.map((t) => t.provider)).toEqual(['nvidia', 'openrouter']);
    });

    it('says which key keeps them going today when Gemini is at its limit, and suggests a screenshot reader', () => {
        const advice = keyAdvice(view([key('gemini'), key('groq'), key('nvidia')], 7, 100_000, [entry('gemini', 'exhausted'), entry('nvidia', 'healthy')]));
        expect(advice.usage).toContain('Gemini is at a limit right now');
        expect(advice.tips.map((t) => t.provider)).toEqual(['openrouter', 'cohere']);
    });

    it('suggests NVIDIA to someone whose tasks are builds, even on a light week', () => {
        const advice = keyAdvice(view([key('gemini'), key('groq')], 3, 220_000));
        expect(advice.tips.map((t) => t.provider)).toEqual(['nvidia']);
        expect(advice.tips[0]!.why).toMatch(/^Your tasks are builds \(about 220K tokens each\)/);
    });

    it('suggests nothing more to a light user who has the basics, and notes keys that share one account', () => {
        const advice = keyAdvice(view([key('gemini'), key('groq', 'g1'), key('groq', 'g2')], 7, 80_000));
        expect(advice.tips).toEqual([]);
        expect(advice.doubled).toEqual(['groq']);
    });
});
