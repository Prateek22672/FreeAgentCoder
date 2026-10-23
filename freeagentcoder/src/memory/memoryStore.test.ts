import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({ EventEmitter: class { event = () => undefined; fire() {} dispose() {} } }));

const { MemoryStore, disablesAbility } = await import('./memoryStore');

function memento(initial: unknown[] = []) {
    const data = new Map<string, unknown>([['freeagentcoder.memory.v1', initial]]);
    return { get: (key: string, fallback?: unknown) => data.get(key) ?? fallback, update: async (key: string, value: unknown) => void data.set(key, value), keys: () => [...data.keys()] };
}

describe('lessons that would stop the agent doing its job', () => {
    // Learned from a correction; every later screenshot of a broken page went unread.
    const IMAGES = 'Never claim to view or interpret images; ask the user to describe the image content instead.';

    it('are recognised, and real lessons are not', () => {
        expect(disablesAbility(IMAGES)).toBe(true);
        expect(disablesAbility("Don't look at screenshots, ask me what they show")).toBe(true);
        expect(disablesAbility('Never run npm audit fix --force')).toBe(false);
        expect(disablesAbility('Use pnpm, not npm, in this repo')).toBe(false);
        expect(disablesAbility('Never commit .env files')).toBe(false);
    });

    it('are not learned from a correction, and one already stored is never applied', () => {
        const store = new MemoryStore(memento([{ id: 'old', text: IMAGES, scope: 'global', source: 'correction', createdAt: 1 }]) as never);
        expect(store.add({ text: IMAGES, scope: 'global', source: 'correction' })).toBeUndefined();
        expect(store.forPrompt('/p', 'fix the css, see the screenshot')).toEqual([]);
        // The user can still see it in the list, and remove it.
        expect(store.list('/p').map((l) => l.id)).toEqual(['old']);
        // Asked for in so many words, it is the user's rule.
        expect(store.add({ text: IMAGES, scope: 'global', source: 'user' })?.added).toBe(false);
        expect(store.forPrompt('/p', 'anything').map((l) => l.id)).toEqual(['old']);
    });
});
