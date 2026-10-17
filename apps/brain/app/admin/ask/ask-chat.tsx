'use client';

import { useRef, useState } from 'react';
import { Markdown } from '@/components/Markdown';

interface Turn {
    role: 'user' | 'assistant';
    content: string;
    looked?: string[];
    model?: string;
    error?: string;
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

/** The conversation with the admin agent, streamed as it looks at the data and writes. */
export function AskChat() {
    const [turns, setTurns] = useState<Turn[]>([]);
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const abort = useRef<AbortController | null>(null);
    const end = useRef<HTMLDivElement | null>(null);

    const update = (fn: (last: Turn) => Turn) =>
        setTurns((all) => {
            const copy = [...all];
            copy[copy.length - 1] = fn(copy[copy.length - 1]!);
            return copy;
        });

    async function ask(question: string) {
        const text = question.trim();
        if (!text || busy) return;
        const history = [...turns.filter((t) => !t.error).map(({ role, content }) => ({ role, content })), { role: 'user' as const, content: text }];
        setTurns((all) => [...all, { role: 'user', content: text }, { role: 'assistant', content: '', looked: [] }]);
        setDraft('');
        setBusy(true);
        const controller = new AbortController();
        abort.current = controller;
        try {
            const response = await fetch('/api/admin/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: history }), signal: controller.signal });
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
                    const event = JSON.parse(line) as { type: string; delta?: string; name?: string; args?: Record<string, unknown>; ref?: string; model?: string; message?: string };
                    if (event.type === 'text') update((t) => ({ ...t, content: t.content + (event.delta ?? '') }));
                    else if (event.type === 'reset') update((t) => ({ ...t, content: '' }));
                    else if (event.type === 'tool') update((t) => ({ ...t, looked: [...(t.looked ?? []), label(event.name ?? '', event.args ?? {})] }));
                    else if (event.type === 'model') update((t) => ({ ...t, model: event.ref }));
                    else if (event.type === 'error') update((t) => ({ ...t, error: event.message }));
                }
                end.current?.scrollIntoView({ block: 'end' });
            }
        } catch (error) {
            if (!controller.signal.aborted) update((t) => ({ ...t, error: (error as Error).message }));
            else update((t) => ({ ...t, error: 'Stopped.' }));
        } finally {
            setBusy(false);
            abort.current = null;
        }
    }

    return (
        <div className="grid gap-4">
            {!turns.length ? (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {SUGGESTIONS.map((s) => (
                        <button key={s} type="button" onClick={() => void ask(s)} className="rounded-lg border border-line bg-panel px-3.5 py-3 text-left text-[13.5px] text-fg hover:border-accent">
                            {s}
                        </button>
                    ))}
                </div>
            ) : null}

            <div className="grid gap-4">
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
                                            {l}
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
                            {t.model && !busy ? <p className="mt-2 text-[11px] text-faint">Answered by {t.model}</p> : null}
                        </div>
                    ),
                )}
                <div ref={end} />
            </div>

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
            {turns.length ? (
                <button type="button" onClick={() => setTurns([])} disabled={busy} className="justify-self-start text-[12px] text-faint hover:text-fg disabled:opacity-50">
                    New conversation
                </button>
            ) : null}
        </div>
    );
}
