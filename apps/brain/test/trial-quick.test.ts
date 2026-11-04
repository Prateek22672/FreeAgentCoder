import { describe, expect, it } from 'vitest';
import type { PoolTarget } from '@/lib/keypool';
import { plan, quickFirst, quickModel } from '@/lib/trialPlan';

const key = (id: string, provider: string): PoolTarget => ({ id, provider, baseURL: `https://${provider}.test`, apiKey: 'x', contextWindow: 100_000, usedToday: 0, maxTokensParam: 'max_tokens', headers: {} }) as unknown as PoolTarget;

describe('someone sitting there waiting', () => {
    const targets = [key('g1', 'gemini'), key('g2', 'gemini'), key('n1', 'nvidia'), key('q1', 'groq'), key('c1', 'cerebras')];

    it('goes to the fastest providers first, keeping every key', () => {
        const order = quickFirst(plan(targets, 'fast', 1500));
        expect(order.map((t) => t.provider)).toEqual(['groq', 'cerebras', 'gemini', 'gemini', 'nvidia']);
        expect(order).toHaveLength(targets.length);
    });

    it('leaves a coding task as it was: allowance first', () => {
        expect(plan(targets, 'fast', 1500)[0]!.provider).toBe('gemini');
    });

    it('runs the smaller model on Groq, and what the plan says everywhere else', () => {
        expect(quickModel(key('q', 'groq'), 'openai/gpt-oss-120b')).toBe('openai/gpt-oss-20b');
        expect(quickModel(key('g', 'gemini'), 'gemini-3.5-flash-lite')).toBe('gemini-3.5-flash-lite');
    });
});
