import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { deleteChat, getChat, isChatId, listChats, saveChat } = await import('../lib/adminChats');

describe('the admin agent history', () => {
    it('saves a conversation, lists it newest first with its first question as the title, and deletes it', async () => {
        const turns = [
            { role: 'user' as const, content: 'Which keys should I add next, and why?' },
            { role: 'assistant' as const, content: 'Add one Groq key.', looked: ['key_pool'], model: 'gemini:gemini-3.8-flash' },
        ];
        await saveChat({ id: 'chat-aaaa-1111', title: '', createdAt: 1, updatedAt: 1_000, turns });
        await saveChat({ id: 'chat-bbbb-2222', title: '', createdAt: 2, updatedAt: 2_000, turns: [{ role: 'user', content: 'Brief me' }] });
        const list = await listChats();
        expect(list.map((c) => c.id)).toEqual(['chat-bbbb-2222', 'chat-aaaa-1111']);
        expect(list[1]).toMatchObject({ title: 'Which keys should I add next, and why?', turns: 2 });
        expect((await getChat('chat-aaaa-1111'))?.turns[1]).toMatchObject({ looked: ['key_pool'], model: 'gemini:gemini-3.8-flash' });
        await deleteChat('chat-aaaa-1111');
        expect((await listChats()).map((c) => c.id)).toEqual(['chat-bbbb-2222']);
        expect(await getChat('chat-aaaa-1111')).toBeUndefined();
    });

    it('accepts only plain ids', () => {
        expect(isChatId('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(true);
        expect(isChatId('../pb:keypool')).toBe(false);
        expect(isChatId('x')).toBe(false);
    });
});
