import { describe, expect, it } from 'vitest';
import { DEEP_ORDER, FAST_ORDER, orderWith, planRoute } from './catalog';

const keys = ['gemini', 'groq', 'cohere', 'openrouter'].map((provider) => ({ id: provider, provider, label: provider }));
const route = (tier: 'fast' | 'deep') => planRoute(keys, 'auto', tier, () => 0).steps.map((s) => `${s.provider}:${s.model}`);

describe('planRoute', () => {
    it('tries every Gemini model on the key before another provider, and the free router last', () => {
        const deep = route('deep');
        expect(deep.slice(0, 5)).toEqual(['gemini:gemini-3.8-flash', 'gemini:gemini-3.7-flash', 'gemini:gemini-3.6-flash', 'gemini:gemini-3.5-flash', 'gemini:gemini-2.5-flash']);
        expect(deep.indexOf('groq:openai/gpt-oss-120b')).toBeLessThan(deep.indexOf('cohere:command-a-plus-05-2026'));
        expect(deep.at(-1)).toBe('openrouter:openrouter/free');
    });

    it('starts quick tasks on Groq with a backup model on the same key', () => {
        expect(route('fast').slice(0, 2)).toEqual(['groq:openai/gpt-oss-120b', 'groq:qwen/qwen3.8-27b']);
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
