import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
    EventEmitter: class {
        event = () => ({ dispose() {} });
        fire() {}
        dispose() {}
    },
}));

const { KeyStore } = await import('./keyStore');
type Stored = Awaited<ReturnType<InstanceType<typeof KeyStore>['add']>>;

/** The parts of the extension context the store uses, kept in memory. */
function context(keys: Stored[] = []) {
    const state = new Map<string, unknown>([['freeagentcoder.keys.v2', keys]]);
    const secrets = new Map<string, string>();
    return {
        globalState: { get: <T>(key: string, fallback: T) => (state.has(key) ? (state.get(key) as T) : fallback), update: async (key: string, value: unknown) => void state.set(key, value) },
        secrets: { get: async (key: string) => secrets.get(key), store: async (key: string, value: string) => void secrets.set(key, value), delete: async (key: string) => void secrets.delete(key) },
    } as never;
}

const stored = (provider: string, label: string, createdAt: number): Stored => ({ id: `${provider}-${createdAt}`, provider, label, last4: 'abcd', createdAt, enabled: true });

describe('key names', () => {
    it('names a key added without a name after its provider: Gemini 1, Gemini 2, Groq 1', async () => {
        const store = new KeyStore(context());
        expect((await store.add('gemini', '', 'AIzaSyA-first-key-000000000')).label).toBe('Gemini 1');
        expect((await store.add('gemini', '', 'AIzaSyA-second-key-00000000')).label).toBe('Gemini 2');
        expect((await store.add('groq', '', 'gsk_first-key-0000000000000')).label).toBe('Groq 1');
        expect((await store.add('groq', 'Work', 'gsk_second-key-000000000000')).label).toBe('Work');
        expect((await store.add('openrouter', '', 'sk-or-first-key-0000000000')).label).toBe('OpenRouter 1');
    });

    it('renames keys an earlier version called "Key 1", "Key 2" after their provider, and keeps names people typed', async () => {
        const store = new KeyStore(context([stored('groq', 'Key 2', 2), stored('groq', 'Key 1', 1), stored('gemini', 'Key 1', 3), stored('gemini', 'Personal', 4)]));
        await store.renameAutomatic();
        const names = Object.fromEntries(store.list().map((k) => [k.id, k.label]));
        expect(names).toEqual({ 'groq-1': 'Groq 1', 'groq-2': 'Groq 2', 'gemini-3': 'Gemini 2', 'gemini-4': 'Personal' });
    });
});
