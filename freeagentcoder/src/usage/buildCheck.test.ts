import { describe, expect, it } from 'vitest';
import { checkBuildKeys, keySetOf, type Supply } from './buildCheck';

const now = Date.UTC(2026, 11, 16, 12, 0);
const gemini = (model: string, left: number, backAt?: number): Supply => ({ key: 'Personal', provider: 'gemini', model, left, backAt });

describe('are the keys enough for a build', () => {
    it('says nothing when the strong models have room for it', () => {
        const check = checkBuildKeys({ need: 35, keys: 1, now, supply: ['a', 'b', 'c'].map((m) => gemini(m, 20)) });
        expect(check.level).toBe('ok');
        expect(check.strongLeft).toBe(60);
    });

    it('is tight when Gemini is nearly spent and NVIDIA would carry on, as on 16 Dec', () => {
        const supply: Supply[] = [gemini('g4', 0, now + 3_600_000), gemini('g38', 0, now + 3_600_000), gemini('g36', 8), { key: 'Work', provider: 'nvidia', model: 'nemotron' }];
        const check = checkBuildKeys({ need: 35, keys: 2, now, supply });
        expect(check.level).toBe('tight');
        expect(check.strongLeft).toBe(8);
        expect(check.detail).toContain('about 8 left today. After that, NVIDIA takes over, which is slower.');
        // Gemini and NVIDIA are there: another provider is named, never a second account at one.
        expect(check.detail).toContain('A free key from Groq or OpenRouter adds one more model to fall back on.');
        expect(check.detail).not.toMatch(/account/i);
        expect(check.sources).toEqual([
            { name: 'Gemini · Personal', left: 8, models: 3, spentModels: 2, backAt: now + 3_600_000 },
            { name: 'NVIDIA · Work', left: undefined, models: 1, spentModels: 0, backAt: undefined },
        ]);
    });

    it('is short when nothing could take over', () => {
        const check = checkBuildKeys({ need: 35, keys: 1, now, supply: [gemini('g4', 10), { key: 'Free', provider: 'groq', model: 'llama', fallback: true }] });
        expect(check.level).toBe('short');
        expect(check.detail).toContain('No other key can take over, so the build may stop part way.');
        // What would carry it on: NVIDIA, which is not counted by the day.
        expect(check.detail).toContain('A free NVIDIA key keeps it going when the others run out.');
    });

    it('says nothing more is needed once every free provider has a key', () => {
        const supply: Supply[] = [gemini('g4', 5), { key: 'W', provider: 'nvidia', model: 'n', left: 0, backAt: now + 1 }, { key: 'G', provider: 'groq', model: 'q', fallback: true }, { key: 'O', provider: 'openrouter', model: 'o', fallback: true }];
        expect(checkBuildKeys({ need: 35, keys: 4, now, supply }).detail).toContain('You have a key from every free provider');
    });

    it('leaves keys with no known daily limit alone: an NVIDIA-only setup builds on', () => {
        expect(checkBuildKeys({ need: 35, keys: 1, now, supply: [{ key: 'Work', provider: 'nvidia', model: 'nemotron' }] }).level).toBe('ok');
    });

    it('names a key set the same way in any order', () => {
        expect(keySetOf(['b', 'a'])).toBe(keySetOf(['a', 'b']));
    });
});
