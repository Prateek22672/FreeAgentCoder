'use client';

import { useEffect, useRef, useState } from 'react';
import { Markdown } from '@/components/Markdown';

interface Turn {
    role: 'user' | 'assistant';
    content: string;
    looked?: string[];
    model?: string;
    error?: string;
}

interface Summary {
    id: string;
    title: string;
    updatedAt: number;
    turns: number;
}

const LABELS: Record<string, string> = {
    overview: 'Overview',
    free_trial: 'Free trial',
    key_pool: 'Key pool',
    tasks: 'Tasks',
    quality: 'Quality score',
    models: 'Models',
    events: 'Event log',
    learning: 'Learning',
    test_lab: 'Test lab',
    growth: 'Marketplace',
    roles: 'Roles',
    roadmap: 'Roadmap',
    project_docs: 'Docs',
};

const SUGGESTIONS = [
    'Brief me: what changed, what needs action, what is going well?',
    'Which keys should I add next, and why?',
    'How is the free trial doing this week?',
    'Why are tasks failing, and what would fix the most?',
    'Which model works best for building, by real results?',
    'Are we ready to publish? Check everything.',
];

const label = (name: string, args: Record<string, unknown>) => {
    const base = LABELS[name] ?? name;
    if (name === 'project_docs' && typeof args.query === 'string') return `${base}: ${args.query}`;
    if (typeof args.days === 'number') return `${base} · ${args.days} days`;
    if (typeof args.source === 'string') return `${base} · ${args.source}`;
    return base;
};

function ago(at: number): string {
    const minutes = Math.round((Date.now() - at) / 60_000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} h ago`;
    const days = Math.round(hours / 24);
    return days < 30 ? `${days} d ago` : new Date(at).toISOString().slice(0, 10);
}

/** The conversation with the admin agent, streamed as it looks at the data and writes, with every conversation saved. */
export function AskChat() {
    const [turns, setTurns] = useState<Turn[]>([]);
    const [chatId, setChatId] = useState<string | undefined>();
    const [history, setHistory] = useState<Summary[] | undefined>();
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const abort = useRef<AbortController | null>(null);
    const end = useRef<HTMLDivElement | null>(null);

    const loadHistory = async () => {
        try {
            const response = await fetch('/api/admin/chats', { cache: 'no-store' });
            const body = (await response.json()) as { chats?: Summary[] };
            setHistory(body.chats ?? []);
        } catch {
            setHistory([]);
        }
    };
    useEffect(() => {
        void loadHistory();
    }, []);

    const update = (fn: (last: Turn) => Turn) =>
        setTurns((all) => {
            const copy = [...all];
            copy[copy.length - 1] = fn(copy[copy.length - 1]!);
            return copy;
        });

    async function open(id: string) {
        if (busy) return;
        try {
            const response = await fetch(`/api/admin/chats?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
            if (!response.ok) return;
            const chat = (await response.json()) as { id: string; turns: Turn[] };
            setTurns(chat.turns);
            setChatId(chat.id);
        } catch {
            // Left as it is.
        }
    }

    async function remove(id: string) {
        if (busy) return;
        await fetch(`/api/admin/chats?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => undefined);
        if (id === chatId) {
            setTurns([]);
            setChatId(undefined);
        }
        void loadHistory();
    }

    function startNew() {
        if (busy) return;
        setTurns([]);
        setChatId(undefined);
    }

    async function ask(question: string) {
        const text = question.trim();
        if (!text || busy) return;
        const id = chatId ?? crypto.randomUUID();
        setChatId(id);
        const messages = [...turns.filter((t) => !t.error || t.content).map(({ role, content }) => ({ role, content })), { role: 'user' as const, content: text }];
        setTurns((all) => [...all, { role: 'user', content: text }, { role: 'assistant', content: '', looked: [] }]);
        setDraft('');
        setBusy(true);
        const controller = new AbortController();
        abort.current = controller;
        try {
            const response = await fetch('/api/admin/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: id, messages }), signal: controller.signal });
            if (!response.ok || !response.body) {
                const body = (await response.json().catch(() => ({}))) as { error?: string };
                update((t) => ({ ...t, error: body.error ?? `The request failed (${response.status}).` }));
                return;
            }
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let tail = '';
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                const lines = (tail + decoder.decode(value, { stream: true })).split('\n');
                tail = lines.pop() ?? '';
                for (const line of lines) {
                    if (!line.trim()) continue;
                    const event = JSON.parse(line) as { type: string; delta?: string; name?: string; args?: Record<string, unknown>; ref?: string; message?: string };
                    if (event.type === 'text') update((t) => ({ ...t, content: t.content + (event.delta ?? '') }));
                    else if (event.type === 'reset') update((t) => ({ ...t, content: '' }));
                    else if (event.type === 'tool') update((t) => ({ ...t, looked: [...(t.looked ?? []), label(event.name ?? '', event.args ?? {})] }));
                    else if (event.type === 'model') update((t) => ({ ...t, model: event.ref }));
                    else if (event.type === 'error') update((t) => ({ ...t, error: event.message }));
                    else if (event.type === 'saved') void loadHistory();
                }
                end.current?.scrollIntoView({ block: 'end' });
            }
        } catch (error) {
            update((t) => ({ ...t, error: controller.signal.aborted ? 'Stopped.' : (error as Error).message }));
        } finally {
            setBusy(false);
            abort.current = null;
        }
    }

    return (
        <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
            <aside className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
                <button
                    type="button"
                    onClick={startNew}
                    disabled={busy}
                    className="w-full rounded-lg border border-line-strong px-3 py-2 text-left text-[13px] font-medium text-fg hover:border-accent disabled:opacity-50"
                >
                    + New conversation
                </button>
                <p className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wide text-muted">History</p>
                {history === undefined ? (
                    <p className="text-[12.5px] text-faint">Loading…</p>
                ) : !history.length ? (
                    <p className="text-[12.5px] leading-relaxed text-faint">Conversations are saved here after each answer.</p>
                ) : (
                    <ul className="grid gap-1">
                        {history.map((c) => (
                            <li key={c.id} className={`group flex items-start gap-1 rounded-md ${c.id === chatId ? 'bg-panel-2' : 'hover:bg-panel'}`}>
                                <button type="button" onClick={() => void open(c.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left">
                                    <span className="line-clamp-2 text-[12.5px] leading-snug text-fg">{c.title}</span>
                                    <span className="mt-0.5 block text-[11px] text-faint">
                                        {ago(c.updatedAt)} · {Math.ceil(c.turns / 2)} {Math.ceil(c.turns / 2) === 1 ? 'question' : 'questions'}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void remove(c.id)}
                                    title="Delete this conversation"
                                    className="mr-1 mt-1.5 rounded px-1.5 text-[14px] text-faint opacity-0 hover:text-bad group-hover:opacity-100"
                                >
                                    ×
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </aside>

            <div className="grid min-w-0 content-start gap-4">
                {!turns.length ? (
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {SUGGESTIONS.map((s) => (
                            <button key={s} type="button" onClick={() => void ask(s)} className="rounded-lg border border-line bg-panel px-3.5 py-3 text-left text-[13.5px] text-fg hover:border-accent">
                                {s}
                            </button>
                        ))}
                    </div>
                ) : null}

                {turns.map((t, i) =>
                    t.role === 'user' ? (
                        <div key={i} className="ml-auto max-w-[85%] rounded-xl bg-accent/15 px-4 py-2.5 text-[14px] text-fg">
                            {t.content}
                        </div>
                    ) : (
                        <div key={i} className="rounded-xl border border-line bg-panel px-4 py-3">
                            {t.looked?.length ? (
                                <div className="mb-2 flex flex-wrap gap-1.5">
                                    {t.looked.map((l, n) => (
                                        <span key={n} className="rounded-full border border-line bg-bg/50 px-2 py-0.5 text-[11.5px] text-muted">
                                            {LABELS[l] ?? l}
                                        </span>
                                    ))}
                                </div>
                            ) : null}
                            {t.content ? (
                                <Markdown text={t.content} known={new Set()} onOpen={() => undefined} />
                            ) : !t.error ? (
                                <p className="animate-pulse text-[13.5px] text-muted">{t.looked?.length ? 'Reading the data…' : 'Thinking…'}</p>
                            ) : null}
                            {t.error ? <p className="mt-2 text-[13px] text-bad">{t.error}</p> : null}
                            {t.model && !(busy && i === turns.length - 1) ? <p className="mt-2 text-[11px] text-faint">Answered by {t.model}</p> : null}
                        </div>
                    ),
                )}
                <div ref={end} />

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        void ask(draft);
                    }}
                    className="sticky bottom-3 flex items-end gap-2 rounded-xl border border-line-strong bg-panel p-2 shadow-lg"
                >
                    <textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void ask(draft);
                            }
                        }}
                        rows={2}
                        placeholder="Ask anything about FreeAgentCoder: users, the trial, keys, models, failures, learning, how it works…"
                        className="min-h-11 flex-1 resize-none bg-transparent px-2 py-1.5 text-[14px] text-fg outline-none placeholder:text-faint"
                    />
                    {busy ? (
                        <button type="button" onClick={() => abort.current?.abort()} className="h-10 rounded-md border border-line px-4 text-[13px] text-muted hover:text-fg">
                            Stop
                        </button>
                    ) : (
                        <button type="submit" disabled={!draft.trim()} className="h-10 rounded-md bg-accent px-4 text-[13px] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-50">
                            Ask
                        </button>
                    )}
                </form>
            </div>
        </div>
    );
}
