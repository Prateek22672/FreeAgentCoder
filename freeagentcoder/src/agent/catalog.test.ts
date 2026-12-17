import { describe, expect, it } from 'vitest';
import { DEEP_ORDER, FAST_ORDER, orderWith, planRoute } from './catalog';

const keys = ['gemini', 'groq', 'cohere', 'openrouter'].map((provider) => ({ id: provider, provider, label: provider }));
const route = (tier: 'fast' | 'deep') => planRoute(keys, 'auto', tier, () => 0).steps.map((s) => `${s.provider}:${s.model}`);

describe('planRoute', () => {
    it('tries every Gemini model on the key before another provider, and the free router last', () => {
        const deep = route('deep');
        expect(deep.slice(0, 5)).toEqual(['gemini:gemini-4-hydrogen', 'gemini:gemini-3.8-flash', 'gemini:gemini-3.6-flash', 'gemini:gemini-3.7-flash', 'gemini:gemini-3.5-flash']);
        // gemini-2.5-flash is left out: Google redirects it to 3.5 Flash-Lite from 1 Dec 2026, a light model under a deep name.
        expect(deep).not.toContain('gemini:gemini-2.5-flash');
        expect(deep.indexOf('groq:openai/gpt-oss-120b')).toBeLessThan(deep.indexOf('cohere:command-a-plus-05-2026'));
        expect(deep.at(-1)).toBe('openrouter:openrouter/free');
    });

    it('starts quick tasks on Gemini Flash-Lite with a backup model on the same key', () => {
        expect(route('fast').slice(0, 2)).toEqual(['gemini:gemini-3.5-flash-lite', 'gemini:gemini-3.1-flash-lite']);
    });

    it('sends quick work past a provider that has been slow here, but keeps deep work on the strongest', () => {
        // The order every install was sent, and a Gemini that took 18 to 25 seconds to say hello back.
        const learned = { fast: ['gemini', 'groq', 'nvidia'], deep: ['gemini', 'nvidia'] };
        const providers = (tier: 'fast' | 'deep', slow?: Set<string>) => [...new Set(planRoute(keys, 'auto', tier, () => 0, learned, slow).steps.map((s) => s.provider))];
        expect(providers('fast')).toEqual(['gemini', 'groq', 'openrouter', 'cohere']);
        // Behind the quick ones, still ahead of the free router and Cohere's trial key.
        expect(providers('fast', new Set(['gemini']))).toEqual(['groq', 'gemini', 'openrouter', 'cohere']);
        expect(providers('deep', new Set(['gemini']))[0]).toBe('gemini');
    });
});

describe('orderWith', () => {
    it('puts the providers real outcomes rank best first, and keeps the free router and trial last', () => {
        const defaults = ['gemini', 'nvidia', 'mistral', 'groq', 'cohere', 'openrouter', 'trial'];
        expect(orderWith(defaults, ['nvidia', 'groq'])).toEqual(['nvidia', 'groq', 'gemini', 'mistral', 'cohere', 'openrouter', 'trial']);
        expect(orderWith(defaults, ['openrouter', 'unknown'])).toEqual(defaults);
        expect(orderWith(defaults)).toEqual(defaults);
    });

    it('never moves Cohere or Mistral up, whose free use runs out within a month or needs a phone check', () => {
        const defaults = ['gemini', 'nvidia', 'mistral', 'groq', 'cohere', 'openrouter', 'trial'];
        // The order the server sent every 0.6.1 user, learned from tasks that "completed" by giving up.
        expect(orderWith(defaults, ['cohere', 'gemini', 'mistral'])).toEqual(defaults);
    });

    it('sends complex work to NVIDIA and the free trial before Cohere with the order the site sends today', () => {
        // Gemini busy and out of quota on 20 Oct 2026: with this order every complex step went to Cohere, which looped.
        expect(orderWith(DEEP_ORDER, ['gemini', 'cohere', 'nvidia'])).toEqual(['gemini', 'nvidia', 'mistral', 'groq', 'trial', 'cohere', 'openrouter']);
        expect(orderWith(FAST_ORDER, ['gemini', 'groq', 'nvidia'])).toEqual(['gemini', 'groq', 'nvidia', 'mistral', 'openrouter', 'cohere', 'trial']);
    });
});

describe('the model menu shows what Auto routes to (17 Dec)', () => {
    it('lists Gemini 4 Hydrogen first for Gemini, and keeps the preset models', async () => {
        const { menuModels, providerViews } = await import('./catalog');
        const gemini = providerViews().find((p) => p.id === 'gemini')!;
        expect(gemini.models[0]).toBe('gemini-4-hydrogen');
        expect(gemini.models).toEqual(expect.arrayContaining(['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']));
        expect(new Set(gemini.models).size).toBe(gemini.models.length);
        expect(menuModels('nobody', ['a', 'b'])).toEqual(['a', 'b']);
    });
});
