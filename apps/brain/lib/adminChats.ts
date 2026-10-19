import 'server-only';
import { store } from './kv';

/**
 * The admin agent's conversations, kept in the site's store (Supabase, the
 * fac_kv table): one row per conversation and one index row listing them,
 * newest first. Saved by the server when each answer ends (a stopped answer
 * keeps what it had written).
 */

export interface ChatTurn {
    role: 'user' | 'assistant';
    content: string;
    /** The data the agent looked at for this answer. */
    looked?: string[];
    model?: string;
    error?: string;
    at?: number;
}

export interface AdminChat {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    turns: ChatTurn[];
}

export interface ChatSummary {
    id: string;
    title: string;
    updatedAt: number;
    turns: number;
}

const INDEX = 'pb:adminchat:index';
const KEEP = 10 * 365 * 24 * 60 * 60;
const MAX_CHATS = 300;
const MAX_TURNS = 200;
const row = (id: string) => `pb:adminchat:${id}`;

export const isChatId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(id);

const parse = <T,>(raw: string | null | undefined, fallback: T): T => {
    try {
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
};

export async function listChats(): Promise<ChatSummary[]> {
    const [raw] = await store.getMany([INDEX]);
    return parse<ChatSummary[]>(raw, []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getChat(id: string): Promise<AdminChat | undefined> {
    if (!isChatId(id)) return undefined;
    const [raw] = await store.getMany([row(id)]);
    const chat = parse<AdminChat | undefined>(raw, undefined);
    return chat?.id === id ? chat : undefined;
}

export async function saveChat(chat: AdminChat): Promise<void> {
    const turns = chat.turns.slice(-MAX_TURNS);
    const firstQuestion = turns.find((t) => t.role === 'user')?.content ?? 'Conversation';
    const clean: AdminChat = { ...chat, turns, title: chat.title || firstQuestion.replace(/\s+/g, ' ').trim().slice(0, 80) };
    await store.put(row(chat.id), JSON.stringify(clean), KEEP);
    const index = (await listChats()).filter((c) => c.id !== chat.id);
    index.unshift({ id: clean.id, title: clean.title, updatedAt: clean.updatedAt, turns: clean.turns.length });
    const kept = index.slice(0, MAX_CHATS);
    await store.put(INDEX, JSON.stringify(kept), KEEP);
    // Conversations past the limit expire in a second.
    await Promise.all(index.slice(MAX_CHATS).map((c) => store.put(row(c.id), '', 1)));
}

export async function deleteChat(id: string): Promise<void> {
    if (!isChatId(id)) return;
    await store.put(INDEX, JSON.stringify((await listChats()).filter((c) => c.id !== id)), KEEP);
    await store.put(row(id), '', 1);
}
