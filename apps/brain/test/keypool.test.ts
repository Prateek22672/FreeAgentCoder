import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import { nextPoolLabel } from '../lib/keypool';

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
