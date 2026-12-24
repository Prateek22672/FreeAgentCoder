import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { site } from '../data/site';
import { api } from '../lib/api';
import type { ChatStatusAnswer, ConversationDetail, ConversationSummary, ItemAnswer, ListAnswer } from '../shared/api';

type Message = ConversationDetail['messages'][number];

const BASE = import.meta.env.VITE_API_URL ?? '';
const said = (failure: unknown) => (failure instanceof Error ? failure.message : 'Something went wrong. Try again.');

/** The chat: past conversations in a side list (searched by what was said), and the one open. */
export function Chat() {
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [demo, setDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // What is in the search box now, and which list was asked for last: a slower, older answer never replaces it.
  const searching = useRef('');
  const asked = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++asked.current;
    const q = searching.current.trim();
    const answer = await api<ListAnswer<ConversationSummary>>(`/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`);
    if (mine === asked.current) setList(answer.data);
  }, []);

  useEffect(() => {
    searching.current = query;
    const timer = setTimeout(() => void refresh().catch((failure: unknown) => setError(said(failure))), query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [query, refresh]);

  useEffect(() => {
    api<ChatStatusAnswer>('/chat/status')
      .then((answer) => setDemo(answer.demo))
      .catch(() => setDemo(false));
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  // Leaving a conversation does not stop its answer: it finishes and is saved, only no longer shown here. Stop does.
  const leave = () => {
    stop.current = null;
    setBusy(false);
  };

  const startNew = () => {
    leave();
    setCurrent(null);
    setMessages([]);
    setError('');
    setDrawer(false);
  };

  const open = async (id: string) => {
    leave();
    setError('');
    setDrawer(false);
    try {
      const answer = await api<ItemAnswer<ConversationDetail>>(`/conversations/${id}`);
      setCurrent(id);
      setMessages(answer.data.messages);
    } catch (failure) {
      setError(said(failure));
    }
  };

  const remove = async (item: ConversationSummary) => {
    if (!window.confirm(`Delete “${item.title}”?`)) return;
    try {
      await api.delete(`/conversations/${item.id}`);
      if (current === item.id) startNew();
      await refresh();
    } catch (failure) {
      setError(said(failure));
    }
  };

  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    const controller = new AbortController();
    stop.current = controller;
    /** This answer's conversation is still the one on screen. */
    const shown = () => stop.current === controller;
    setBusy(true);
    setError('');
    setDraft('');
    setMessages((all) => [...all, { role: 'user', content: message }, { role: 'assistant', content: '' }]);
    try {
      // Read as it arrives, so not through api(), which waits for the whole answer.
      const response = await fetch(`${BASE}/api/chat`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conversationId: current ?? undefined, message }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const problem = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(problem?.error ?? `The message was not sent (${response.status}).`);
      }
      const id = response.headers.get('X-Conversation-Id');
      if (id && shown()) setCurrent(id);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const piece = decoder.decode(value, { stream: true });
        if (shown()) setMessages((all) => [...all.slice(0, -1), { role: 'assistant', content: (all[all.length - 1]?.content ?? '') + piece }]);
      }
    } catch (failure) {
      if (shown() && !controller.signal.aborted) {
        setMessages((all) => all.slice(0, -2));
        setDraft(message);
        setError(said(failure));
      }
    } finally {
      if (shown()) setBusy(false);
      void refresh().catch(() => {});
    }
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  return (
    <div className="relative flex h-full">
      <aside className={`${drawer ? 'absolute inset-0 z-10 flex bg-paper' : 'hidden'} w-full flex-col gap-3 border-r border-line p-3 md:static md:flex md:w-72 md:bg-surface`} aria-label="Past conversations">
        <button type="button" onClick={startNew} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-on-accent">
          New chat
        </button>
        <input type="search" aria-label="Search conversations" placeholder="Search conversations" value={query} onChange={(event) => setQuery(event.target.value)} className="rounded-xl border border-ink/15 bg-transparent px-3 py-2 text-sm focus:border-accent focus:outline-none" />
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {list.map((item) => (
            <li key={item.id} className={`group flex items-center gap-1 rounded-lg ${current === item.id ? 'bg-ink/8' : 'hover:bg-ink/5'}`}>
              <button type="button" onClick={() => void open(item.id)} aria-current={current === item.id ? 'true' : undefined} className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm">
                {item.title}
              </button>
              <button type="button" onClick={() => void remove(item)} aria-label={`Delete ${item.title}`} className="px-2 py-2 text-ink/40 hover:text-ink">
                ×
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink/50">{query ? 'Nothing found.' : 'No conversations yet.'}</li>}
        </ul>
        <button type="button" onClick={() => setDrawer(false)} className="text-sm text-ink/60 md:hidden">
          Back to the chat
        </button>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-label="Conversation">
        <div className="flex items-center justify-between gap-3 border-b border-ink/10 px-4 py-2 md:hidden">
          <button type="button" onClick={() => setDrawer(true)} className="text-sm font-medium">
            Conversations
          </button>
          <button type="button" onClick={startNew} className="text-sm text-ink/70">
            New chat
          </button>
        </div>
        {demo && <p className="border-b border-ink/10 bg-ink/5 px-4 py-2 text-center text-xs text-ink/70">Demo mode: put GEMINI_API_KEY in server/.env and restart for real answers.</p>}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto flex max-w-2xl flex-col gap-4">
            {messages.length === 0 && (
              <div className="py-16 text-center">
                <h1 className="font-heading text-3xl font-semibold tracking-tight">How can I help?</h1>
                <p className="mt-2 text-ink/60">{site.description}</p>
              </div>
            )}
            {messages.map((message, index) => (
              <div key={index} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 leading-relaxed ${message.role === 'user' ? 'self-end bg-accent text-on-accent' : 'self-start border border-line bg-surface'}`}>
                {message.content || <span className="text-ink/40">Thinking…</span>}
              </div>
            ))}
            <div ref={end} />
          </div>
        </div>

        <form onSubmit={(event) => void send(event)} className="border-t border-ink/10 px-4 py-3">
          <div className="mx-auto max-w-2xl">
            {error && (
              <p role="alert" className="mb-2 text-sm text-red-600">
                {error}
              </p>
            )}
            <div className="flex items-end gap-2">
              <textarea aria-label="Message" rows={1} placeholder="Type a message" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKey} className="max-h-40 min-h-11 flex-1 resize-y rounded-xl border border-ink/15 bg-transparent px-3 py-2.5 focus:border-accent focus:outline-none" />
              {busy ? (
                <button type="button" onClick={() => stop.current?.abort()} className="h-11 rounded-xl border border-ink/20 px-4 text-sm font-medium">
                  Stop
                </button>
              ) : (
                <button type="submit" disabled={!draft.trim()} className="h-11 rounded-xl bg-accent px-5 text-sm font-medium text-on-accent disabled:opacity-50">
                  Send
                </button>
              )}
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
