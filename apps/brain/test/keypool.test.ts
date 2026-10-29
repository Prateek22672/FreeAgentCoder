import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { nextPoolLabel, renumbered } from '../lib/keypool';

describe('names for pool keys added without one', () => {
    it('numbers them per provider instead of a row of identical names', () => {
        const pool = [
            { provider: 'gemini', label: 'Google Gemini 1' },
            { provider: 'gemini', label: 'Google Gemini 2' },
            { provider: 'groq', label: 'Main' },
        ];
        expect(nextPoolLabel(pool, 'gemini')).toBe('Google Gemini 3');
        expect(nextPoolLabel(pool, 'groq')).toBe('Groq 2');
        expect(nextPoolLabel(pool, 'openrouter')).toBe('OpenRouter 1');
        expect(nextPoolLabel([], 'pexels')).toBe('Pexels 1');
    });
});

describe('renaming the keys by provider', () => {
    it('numbers every key by its provider in the order added, and leaves a custom provider its own name', () => {
        const pool = [
            { provider: 'gemini', label: 'G17', addedAt: 30 },
            { provider: 'groq', label: 'g1', addedAt: 10 },
            { provider: 'gemini', label: 'Main Gemini', addedAt: 20 },
            { provider: 'custom', label: 'xKiro', addedAt: 5 },
            { provider: 'gemini', label: 'g2', addedAt: 40 },
        ];
        expect(renumbered(pool).map((k) => k.label)).toEqual(['Google Gemini 2', 'Groq 1', 'Google Gemini 1', 'xKiro', 'Google Gemini 3']);
        // Removing the first one closes the gap, and a new key is counted after the others.
        expect(renumbered(pool.filter((k) => k.label !== 'Main Gemini')).map((k) => k.label)).toEqual(['Google Gemini 1', 'Groq 1', 'xKiro', 'Google Gemini 2']);
        expect(nextPoolLabel(renumbered(pool), 'gemini')).toBe('Google Gemini 4');
    });
});
