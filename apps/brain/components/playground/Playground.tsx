'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { strToU8, zipSync } from 'fflate';
import { Icon } from '@/components/icons';
import { KeyPanel } from '@/components/KeyPanel';
import { Logo } from '@/components/Logo';
import { RunPanel, startScript, toTree } from '@/components/workbench/RunPanel';
import { type Goal, firstRequest, starterFor, suggestGoal } from '@/lib/brief';
import { ownKeyHeaders, useOwnKey } from '@/lib/keys';
import { type Project, type Turn, listProjects, newId, readProject, saveProject } from '@/lib/shelf';
import { STARTERS, starterById } from '@/lib/starters';
import { pageColours, staticPage } from '@/lib/staticPage';
import { templateById } from '@/lib/templates';
import { planWebFyx, smallTalk, withPackages } from '@/lib/webFyx';
import { shelfOf } from '@/lib/account/online';
import type { ProviderId } from '@/lib/account/setup';
import { useAccount, type Account } from '@/lib/account/useAccount';
import { AccountWindow, SavedMark } from './Account';
import { GithubExport } from './GithubExport';
import { LookButton } from './LookButton';
import { PagePreview } from './PagePreview';
import { Start, describeImport } from './Start';

/**
 * Fyxable: the first screen, and the workbench behind it. The chat is on the left and what is being made on the right, as a
 * preview or as its code. A plain page shows at once; a project with a package.json runs in this tab, by itself once the
 * agent has built something. Work is kept in this browser (lib/shelf.ts); for who logs in, a copy is saved online as well.
 */

/** What a phone shows of the workbench. */
type View = 'chat' | 'preview' | 'code';
/** This page's own address: /fyxable on the site, and the front page of work.freeagentcoder.com. */
const home = () => (window.location.pathname === '/' ? '/' : '/fyxable');
const MAX_UNDO = 30;

/** A small editor: line numbers, Tab indents, nothing to load. */
function Editor({ value, onChange }: { value: string; onChange: (next: string) => void }) {
    const lines = value.split('\n').length;
    const gutter = useRef<HTMLDivElement>(null);
    return (
        <div className="flex min-h-0 flex-1 overflow-hidden bg-bg font-mono text-[13px] leading-[1.6]">
            <div ref={gutter} className="shrink-0 select-none overflow-hidden border-r border-line px-3 py-3 text-right text-faint" aria-hidden>
                {Array.from({ length: lines }, (_, i) => (
                    <div key={i}>{i + 1}</div>
                ))}
            </div>
            <textarea
                value={value}
                spellCheck={false}
                wrap="off"
                onChange={(e) => onChange(e.target.value)}
                onScroll={(e) => {
                    if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
                }}
                onKeyDown={(e) => {
                    if (e.key !== 'Tab') return;
                    e.preventDefault();
                    const el = e.currentTarget;
                    const { selectionStart: start, selectionEnd: end } = el;
                    onChange(`${value.slice(0, start)}  ${value.slice(end)}`);
                    requestAnimationFrame(() => el.setSelectionRange(start + 2, start + 2));
                }}
                className="scroll-thin min-h-0 flex-1 resize-none bg-transparent px-3 py-3 text-fg outline-none"
                aria-label="File contents"
            />
        </div>
    );
}

const NOBODY: ProviderId[] = [];

/**
 * `children` is the page's own text about Fyxable: under the first screen, and gone once something is open. `signIn` are
 * the ways to log in that are set up; with none, nothing here mentions accounts.
 */
export function Playground({ children, signIn = NOBODY }: { children?: ReactNode; signIn?: ProviderId[] }) {
    const [ready, setReady] = useState(false);
    const [project, setProject] = useState<Project>();
    const [work, setWork] = useState<Project[]>([]);
    const [idea, setIdea] = useState<string>();
    const [trial, setTrial] = useState<{ remaining: number; limit: number }>();
    const [noTrial, setNoTrial] = useState(false);
    const [notice, setNotice] = useState<string>();
    const { own, keys } = useOwnKey();
    /** Only what someone has done something with goes on the shelf: looking at a design leaves nothing behind. */
    const touched = useRef(false);
    const first = useRef<string | undefined>(undefined);
    const [accountOpen, setAccountOpen] = useState(false);

    const refresh = useCallback(() => {
        listProjects()
            .then(setWork)
            .catch(() => setNotice('This browser keeps no storage for us (a private window, perhaps). Download what you want to keep.'));
    }, []);

    const replace = useCallback((id: string, next: (now: Project) => Project) => setProject((now) => (now?.id === id ? next(now) : now)), []);
    const account = useAccount({ ways: signIn, project, touched, replace, refresh, say: setNotice });
    const { open: openMine } = account;
    const shelf = useMemo(() => shelfOf(work, account.online), [work, account.online]);
    const waiting = useRef<string | undefined>(undefined);
    const mine = useRef(openMine);
    mine.current = openMine;

    const show = useCallback((next: Project, address?: string) => {
        setProject(next);
        if (address) window.history.pushState(null, '', address);
        window.scrollTo(0, 0);
    }, []);

    const openDesign = useCallback(
        async (id: string, push = true) => {
            const design = templateById(id);
            if (!design) return;
            try {
                const response = await fetch(`/templates/${design.id}.html`);
                if (!response.ok) throw new Error();
                const html = await response.text();
                touched.current = false;
                show(
                    {
                        id: newId(),
                        name: design.name,
                        files: { 'index.html': html },
                        active: 'index.html',
                        design: design.id,
                        brief: { goal: 'improve', idea: `${design.name}, a finished design (${design.kind.toLowerCase()}) to make one's own` },
                        turns: [{ role: 'assistant', content: `This is ${design.name}. It is yours to change.\n\nPress “Change words” and type over anything on the page. Pick other colours above it. For more than that, tell me here, like “make it about my bookshop”.`, model: 'no AI used' }],
                        at: Date.now(),
                    },
                    push ? `${home()}?design=${design.id}` : undefined,
                );
            } catch {
                setNotice('That design did not load. Check your connection and try again.');
            }
        },
        [show],
    );

    const build = useCallback(
        (text: string, goal: Goal) => {
            const brief = { goal, idea: text, mobile: suggestGoal(text).mobile };
            const starter = starterById(starterFor(brief)) ?? STARTERS[0]!;
            const id = newId();
            touched.current = true;
            first.current = firstRequest(brief);
            show({ id, name: text.slice(0, 48), files: { ...starter.files }, brief, turns: [], at: Date.now() }, `${home()}?p=${id}`);
        },
        [show],
    );

    // The address says what is open: nothing, a design (?design=), or a project of one's own (?p=).
    useEffect(() => {
        const read = async (starting: boolean) => {
            const at = new URLSearchParams(window.location.search);
            const id = at.get('p');
            const ask = at.get('ask')?.trim().slice(0, 400);
            if (id) {
                const saved = await readProject(id).catch(() => undefined);
                touched.current = Boolean(saved);
                setProject(saved);
                // Not in this browser: it may be online, once we know who this is (below).
                if (!saved && signIn.length && starting) waiting.current = id;
                else if (!saved) window.history.replaceState(null, '', home());
            } else if (templateById(at.get('design'))) {
                await openDesign(at.get('design')!, false);
            } else {
                setProject(undefined);
                if (starting && ask) {
                    window.history.replaceState(null, '', home());
                    setIdea(ask);
                    // Typed on one of our own pages, where Start was pressed: go. From anywhere else it only fills the box in.
                    if (!smallTalk(ask) && document.referrer.startsWith(window.location.origin)) build(ask, suggestGoal(ask).goal);
                }
            }
            setReady(true);
        };
        void read(true);
        refresh();
        const moved = () => void read(false).then(refresh);
        window.addEventListener('popstate', moved);
        return () => window.removeEventListener('popstate', moved);
    }, [build, openDesign, refresh, signIn]);

    // A project from another computer, opened by its address.
    useEffect(() => {
        const id = waiting.current;
        if (!id || account.me === undefined) return;
        waiting.current = undefined;
        void (account.me && account.online.some((k) => k.id === id) ? mine.current(id) : Promise.resolve(undefined)).then((found) => {
            if (!found) {
                window.history.replaceState(null, '', home());
                return;
            }
            touched.current = true;
            show(found);
            refresh();
        });
    }, [account.me, account.online, refresh, show]);

    // How many free requests this visitor has today, before they send anything.
    useEffect(() => {
        void fetch('/api/ai')
            .then((r) => r.json() as Promise<{ trial: { limit: number; remaining: number } | null }>)
            .then((d) => (d.trial ? setTrial({ remaining: d.trial.remaining, limit: d.trial.limit }) : setNoTrial(true)))
            .catch(() => undefined);
    }, []);

    // On the shelf a moment after the last change.
    useEffect(() => {
        if (!project || !touched.current) return;
        const timer = window.setTimeout(() => {
            void saveProject(project).catch(() => setNotice('This could not be saved in the browser. Download it to keep it.'));
        }, 400);
        return () => window.clearTimeout(timer);
    }, [project]);

    const change = useCallback((next: (project: Project) => Project) => {
        setProject((now) => {
            if (!now) return now;
            const changed = next(now);
            if (changed === now) return now;
            if (!touched.current) {
                touched.current = true;
                window.history.replaceState(null, '', `${home()}?p=${now.id}`);
            }
            return { ...changed, at: Date.now() };
        });
    }, []);

    const leave = () => {
        const save = project && touched.current ? saveProject(project).catch(() => undefined) : Promise.resolve();
        account.flush();
        window.history.pushState(null, '', home());
        setIdea(undefined);
        setProject(undefined);
        void save.then(refresh);
    };

    const left = own
        ? keys.length > 1
            ? `Your ${keys.length} free keys, in turn`
            : `Your own ${own.provider} key`
        : trial
          ? `${trial.remaining} of ${trial.limit} free requests left today`
          : noTrial
            ? 'Add your own free key to start'
            : 'Free to try, no account needed';

    if (!ready) {
        return (
            <div className="fyxable">
                <div className="h-dvh">
                    {/* The first screen brings its own heading once it is ready; until then, and for a reader without JavaScript, this is the page's. */}
                    <h1 className="sr-only">Fyxable: build an app in your browser</h1>
                </div>
                {children}
            </div>
        );
    }

    return (
        <div className="fyxable">
            {notice && (
                <p className="fz-notice" role="alert">
                    {notice}
                    <button type="button" onClick={() => setNotice(undefined)} aria-label="Close">
                        <Icon name="close" size={16} />
                    </button>
                </p>
            )}
            {project ? (
                <Workbench key={project.id} project={project} change={change} first={first} left={left} low={!own && (noTrial || trial?.remaining === 0)} onTrial={setTrial} onHome={leave} account={account} onAccount={() => setAccountOpen(true)} />
            ) : (
                <>
                    <Start
                        idea={idea}
                        left={left}
                        shelf={shelf}
                        account={account}
                        onAccount={() => setAccountOpen(true)}
                        onSaveAll={(step) => {
                            const only = shelf.filter((p) => p.where === 'here').map((p) => p.id);
                            return account.saveAll(work.filter((p) => only.includes(p.id)), step).finally(refresh);
                        }}
                        onBuild={build}
                        onDesign={(id) => void openDesign(id)}
                        onImport={(imported) => {
                            const names = Object.keys(imported.files);
                            const id = newId();
                            touched.current = true;
                            show(
                                {
                                    id,
                                    name: imported.name,
                                    files: imported.files,
                                    brief: { goal: 'improve', idea: `${imported.name}, imported from GitHub` },
                                    active: imported.map.important.find((p) => p in imported.files) ?? names.find((p) => /README/i.test(p)) ?? names[0],
                                    turns: [{ role: 'assistant', content: describeImport(imported), model: 'no AI used' }],
                                    at: Date.now(),
                                },
                                `${home()}?p=${id}`,
                            );
                        }}
                        onOpen={(id) => {
                            void account.open(id).then((saved) => {
                                if (!saved) return;
                                touched.current = true;
                                show(saved, `${home()}?p=${id}`);
                            });
                        }}
                        onRemove={(id) => void account.remove(id).catch((error: Error) => setNotice(error.message)).then(refresh)}
                    />
                    {children}
                </>
            )}
            {accountOpen && <AccountWindow account={account} onClose={() => setAccountOpen(false)} />}
        </div>
    );
}

function Workbench({ project, change, first, left, low, onTrial, onHome, account, onAccount }: {
    project: Project;
    change: (next: (project: Project) => Project) => void;
    /** The request that opened it, sent once. */
    first: { current: string | undefined };
    left: string;
    low: boolean;
    onTrial: (trial: { remaining: number; limit: number }) => void;
    onHome: () => void;
    account: Account;
    onAccount: () => void;
}) {
    const { files, turns } = project;
    const [prompt, setPrompt] = useState('');
    const [busy, setBusy] = useState(false);
    const [elapsed, setElapsed] = useState(0);
    const [needKey, setNeedKey] = useState<string>();
    const [running, setRunning] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [view, setView] = useState<View>(project.design || turns.length ? 'preview' : 'chat');
    const [wide, setWide] = useState(false);
    const [chatWidth, setChatWidth] = useState(380);
    const [undo, setUndo] = useState<Record<string, string>[]>([]);
    const chatEnd = useRef<HTMLDivElement>(null);
    const { keys } = useOwnKey();

    const paths = useMemo(() => Object.keys(files).sort((a, b) => a.localeCompare(b)), [files]);
    const active = project.active && project.active in files ? project.active : paths.find((p) => /App\.|index\.html|server\./.test(p)) ?? paths[0];
    const page = staticPage(files);
    const canRun = Boolean(startScript(files['package.json']));
    const design = templateById(project.design);
    /** The colours it opened with: the choices are worked out from these. */
    const [startColours] = useState(() => (page ? pageColours(files[page]!) : []));

    useEffect(() => {
        const saved = Number(window.localStorage.getItem('fyxable.chat'));
        if (saved >= 300 && saved <= 620) setChatWidth(saved);
    }, []);
    // Seconds on the clock while the agent works, as the extension shows.
    useEffect(() => {
        if (!busy) return;
        setElapsed(0);
        const timer = window.setInterval(() => setElapsed((n) => n + 1), 1000);
        return () => window.clearInterval(timer);
    }, [busy]);
    useEffect(() => {
        chatEnd.current?.scrollIntoView({ block: 'nearest' });
    }, [turns, busy, needKey]);

    const say = useCallback((...said: Turn[]) => change((p) => ({ ...p, turns: [...p.turns, ...said].slice(-60) })), [change]);
    /** New files, with the old ones kept for Undo. Typing in the code counts as one change, not one a letter. */
    const put = useCallback(
        (next: Record<string, string>, more: Partial<Project> = {}, quiet = false) => {
            if (!quiet) setUndo((past) => [...past, files].slice(-MAX_UNDO));
            change((p) => ({ ...p, files: next, ...more }));
        },
        [change, files],
    );

    const send = useCallback(
        async (text: string) => {
            setBusy(true);
            setNeedKey(undefined);
            const history = turns.slice(-8).map(({ role, content }) => ({ role, content }));
            say({ role: 'user', content: text });
            try {
                const response = await fetch('/api/playground', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json', ...ownKeyHeaders(keys) },
                    body: JSON.stringify({ files, request: text, brief: project.brief, history }),
                });
                const data = (await response.json()) as {
                    error?: string;
                    needKey?: boolean;
                    message?: string;
                    files?: { path: string; content: string }[];
                    deletes?: string[];
                    model?: string;
                    access?: { mode: string; remaining?: number; limit?: number };
                };
                if (!response.ok) {
                    if (data.needKey) setNeedKey(data.error);
                    say({ role: 'assistant', content: data.error ?? 'Something went wrong. Try again.' });
                    return;
                }
                if (data.access?.mode === 'trial' && typeof data.access.remaining === 'number') onTrial({ remaining: data.access.remaining, limit: data.access.limit ?? 0 });
                const changed = [...(data.files ?? []).map((f) => f.path), ...(data.deletes ?? [])];
                if (changed.length) {
                    setUndo((past) => [...past, files].slice(-MAX_UNDO));
                    change((p) => {
                        const next = { ...p.files };
                        for (const f of data.files ?? []) next[f.path] = f.content;
                        for (const path of data.deletes ?? []) delete next[path];
                        return { ...p, files: next, active: data.files?.[0]?.path ?? p.active };
                    });
                    setView('preview');
                    // The runtime needs a page of its own kind (see next.config.mjs) and a computer, not a phone.
                    if (window.crossOriginIsolated && window.innerWidth >= 1024) setRunning(true);
                }
                say({ role: 'assistant', content: data.message ?? 'Done.', changed, model: data.model?.replace(/^custom:/, '') });
            } catch {
                say({ role: 'assistant', content: 'Could not reach the agent. Check your connection and try again.' });
            } finally {
                setBusy(false);
            }
        },
        [change, files, keys, onTrial, project.brief, say, turns],
    );

    useEffect(() => {
        const request = first.current;
        if (!request) return;
        first.current = undefined;
        void send(request);
    }, [first, send]);

    const download = () => {
        const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([path, content]) => [path, strToU8(content)])));
        const url = URL.createObjectURL(new Blob([zipped.slice().buffer as ArrayBuffer], { type: 'application/zip' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${project.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'project'}.zip`;
        a.click();
        URL.revokeObjectURL(url);
    };
    const addFile = () => {
        const path = window.prompt('New file path, for example src/utils.js')?.trim();
        if (!path || path in files || !/^(?![/\\])(?!.*\.\.)[\w@.\-/ ]{1,200}$/.test(path)) return;
        put({ ...files, [path]: '' }, { active: path });
    };
    const removeFile = (path: string) => {
        const next = { ...files };
        delete next[path];
        put(next);
    };
    const undoLast = () => {
        const before = undo.at(-1);
        if (!before) return;
        setUndo(undo.slice(0, -1));
        put(before, {}, true);
    };

    /** A plain chore is done here, with no model and no tokens. False when it is a job for the agent. */
    const chore = (text: string): boolean => {
        const done = (content: string, changed?: string[]) => {
            say({ role: 'user', content: text }, { role: 'assistant', content, changed, model: 'no AI used' });
            return true;
        };
        // "Yes" after a question is an answer, not small talk.
        const asked = turns.at(-1)?.role === 'assistant' && /\?\s*$/.test(turns.at(-1)!.content);
        const chat = asked ? undefined : smallTalk(text);
        if (chat) return done(chat);
        const plan = planWebFyx(text, files);
        if (!plan) return false;
        if (plan.kind === 'run') {
            if (page) return done('It is already showing, next to the chat.');
            if (!canRun) return false;
            setRunning(true);
            setView('preview');
            return done('Starting it here, next to the chat.');
        }
        if (plan.kind === 'stop') {
            setRunning(false);
            return done('Stopped.');
        }
        if (plan.kind === 'zip') {
            download();
            return done('Downloaded the project as a zip.');
        }
        if (plan.kind === 'github') {
            setExporting(true);
            return done('Opened the GitHub export.');
        }
        if (plan.kind === 'add') {
            const next = withPackages(files['package.json']!, plan.packages, plan.dev);
            if (!next) return false;
            put({ ...files, 'package.json': next }, { active: 'package.json' });
            return done(`Added ${plan.packages.join(', ')} to ${plan.dev ? 'devDependencies' : 'dependencies'}.${running ? ' Stop and run again to install.' : ' They install when you press Run.'}`, ['package.json']);
        }
        removeFile(plan.path);
        return done(`Deleted ${plan.path}. Undo brings it back.`, [plan.path]);
    };
    const submit = () => {
        const text = prompt.trim();
        if (!text || busy) return;
        setPrompt('');
        if (!chore(text)) void send(text);
    };

    const drag = (event: ReactPointerEvent<HTMLDivElement>) => {
        const handle = event.currentTarget;
        handle.setPointerCapture(event.pointerId);
        const from = event.clientX - chatWidth;
        let width = chatWidth;
        const move = (e: PointerEvent) => setChatWidth((width = Math.min(620, Math.max(300, e.clientX - from))));
        const stop = () => {
            handle.removeEventListener('pointermove', move);
            window.localStorage.setItem('fyxable.chat', String(width));
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('lostpointercapture', stop, { once: true });
    };

    return (
        <div className="fz-bench" data-view={view} data-wide={wide ? '' : undefined} style={{ '--chat': `${chatWidth}px` } as CSSProperties}>
            <header className="fz-bar">
                <button type="button" onClick={onHome} className="fz-home" title="Back to Fyxable’s first screen. Your work is kept.">
                    <Logo size={18} /> <span>Fyxable</span>
                </button>
                <input
                    value={project.name}
                    onChange={(event) => change((p) => ({ ...p, name: event.target.value.slice(0, 80) }))}
                    onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                    aria-label="The name of this project"
                    className="fz-title"
                />
                <div className="fz-switch" role="group" aria-label="What to show">
                    {(['preview', 'code'] as const).map((v) => (
                        <button key={v} type="button" aria-pressed={v === 'code' ? view === 'code' : view !== 'code'} onClick={() => setView(v)}>
                            {v === 'code' ? 'Code' : 'Preview'}
                        </button>
                    ))}
                </div>
                <div className="fz-actions">
                    <SavedMark
                        account={account}
                        onAsk={() => {
                            // Asking to save a design they only looked at makes it theirs.
                            if (!project.online) change((p) => ({ ...p }));
                            onAccount();
                        }}
                    />
                    <LookButton size={17} className="fz-look" />
                    <button type="button" onClick={undoLast} disabled={!undo.length} title="Undo the last change">
                        <svg viewBox="0 0 16 16" width={15} height={15} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M6 3 2.8 6.2 6 9.4M3 6.2h6.4a3.7 3.7 0 0 1 0 7.4H6.6" />
                        </svg>
                        <span>Undo</span>
                    </button>
                    <button type="button" onClick={download} className="fz-download">
                        <span>Download</span>
                    </button>
                    <button type="button" onClick={() => setExporting(true)} className="fz-main">
                        <Icon name="github" size={15} /> <span>Put on GitHub</span>
                    </button>
                </div>
            </header>

            <aside className="fz-chat" aria-label="Chat">
                <div className="fz-turns scroll-thin">
                    {turns.map((turn, i) =>
                        turn.role === 'user' ? (
                            <p key={i} className="fz-you">
                                {turn.content}
                            </p>
                        ) : (
                            <div key={i} className="fz-agent">
                                <p>{turn.content}</p>
                                {turn.changed?.length ? (
                                    <ul>
                                        {turn.changed.slice(0, 8).map((path) => (
                                            <li key={path}>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        if (path in files) change((p) => ({ ...p, active: path }));
                                                        setView('code');
                                                    }}
                                                >
                                                    <Icon name="check" size={13} strokeWidth={2.6} /> {path}
                                                </button>
                                            </li>
                                        ))}
                                        {turn.changed.length > 8 && <li>and {turn.changed.length - 8} more</li>}
                                    </ul>
                                ) : null}
                                {turn.model && <small>{turn.model}</small>}
                            </div>
                        ),
                    )}
                    {busy && (
                        <p className="fz-busy" role="status">
                            <i /> {canRun && turns.length < 2 ? 'Building the first version' : 'Working on it'} <span>{elapsed}s</span>
                        </p>
                    )}
                    {needKey && (
                        <div className="fz-key">
                            <KeyPanel reason={needKey} onSaved={() => setNeedKey(undefined)} />
                        </div>
                    )}
                    <div ref={chatEnd} />
                </div>
                <form
                    className="fz-say"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit();
                    }}
                >
                    <textarea
                        value={prompt}
                        rows={2}
                        onChange={(event) => setPrompt(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                event.preventDefault();
                                submit();
                            }
                        }}
                        placeholder={design ? 'Make it about my bookshop' : 'What should change?'}
                        aria-label="Message the agent"
                    />
                    <div>
                        <button type="button" onClick={() => setNeedKey('With your own free key you are not held to the free requests of this site.')} data-low={low ? '' : undefined} title="Use your own free key">
                            {left}
                        </button>
                        <button type="submit" disabled={busy || !prompt.trim()} aria-label="Send">
                            <Icon name="arrowRight" size={17} className="-rotate-90" />
                        </button>
                    </div>
                </form>
            </aside>
            <div className="fz-handle" onPointerDown={drag} role="separator" aria-orientation="vertical" aria-label="Drag to make the chat wider or narrower" />

            <main className="fz-main-side">
                {/* Hidden, not taken away: going to the code and back must not start the app again. */}
                <section className="fz-preview" hidden={view === 'code'} aria-label="Preview">
                    {page ? (
                        <PagePreview files={files} page={page} notes={design?.notes} start={startColours} onChange={(html) => put({ ...files, [page]: html })} onFix={(problem) => void send(`The page shows this error in the browser: ${problem}\nFind the cause and fix it.`)}>
                            <button type="button" aria-pressed={wide} onClick={() => setWide(!wide)} className="fz-tool fz-tool-end">
                                {wide ? 'Show the chat' : 'Whole screen'}
                            </button>
                        </PagePreview>
                    ) : running ? (
                        <RunPanel load={async () => ({ files: toTree(files), run: startScript(files['package.json']) })} live={files} onClose={() => { setRunning(false); setWide(false); }} expanded={wide} onExpand={() => setWide((v) => !v)} />
                    ) : (
                        <div className="fz-idle">
                            {busy ? (
                                <>
                                    <Logo size={54} className="fz-idle-mark" />
                                    <p>Your first version is being written. It starts here by itself.</p>
                                </>
                            ) : (
                                <>
                                    <p>{canRun ? 'It runs in this tab, on your computer.' : 'There is nothing to start in this project yet: it has no dev or start script.'}</p>
                                    {canRun && (
                                        <button type="button" onClick={() => setRunning(true)}>
                                            Run it
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                </section>
                {view === 'code' && (
                    <section className="fz-code" aria-label="Code">
                        <div className="fz-files scroll-thin">
                            <p>
                                Files
                                <button type="button" onClick={addFile} title="New file" aria-label="New file">
                                    +
                                </button>
                            </p>
                            <ul>
                                {paths.map((path) => (
                                    <li key={path} data-on={path === active ? '' : undefined}>
                                        <button type="button" onClick={() => change((p) => ({ ...p, active: path }))}>
                                            {path}
                                        </button>
                                        <button type="button" onClick={() => removeFile(path)} aria-label={`Delete ${path}`} title="Delete. Undo brings it back.">
                                            ×
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col">
                            <select value={active ?? ''} onChange={(event) => change((p) => ({ ...p, active: event.target.value }))} aria-label="Open file" className="fz-pick">
                                {paths.map((path) => (
                                    <option key={path}>{path}</option>
                                ))}
                            </select>
                            {active ? <Typed key={active} value={files[active] ?? ''} onFirst={() => setUndo((past) => [...past, files].slice(-MAX_UNDO))} onChange={(next) => put({ ...files, [active]: next }, {}, true)} /> : <p className="fz-idle">No files yet.</p>}
                        </div>
                    </section>
                )}
            </main>

            <nav className="fz-tabs" aria-label="Parts">
                {(['chat', 'preview', 'code'] as View[]).map((v) => (
                    <button key={v} type="button" onClick={() => setView(v)} aria-current={view === v ? 'page' : undefined}>
                        {v === 'chat' ? 'Chat' : v === 'code' ? 'Code' : 'Preview'}
                    </button>
                ))}
            </nav>
            {exporting && <GithubExport files={files} name={project.name} onClose={() => setExporting(false)} />}
        </div>
    );
}

/** The editor, telling once per stay that typing began, so Undo takes back the whole stretch and not one letter. */
function Typed({ value, onFirst, onChange }: { value: string; onFirst: () => void; onChange: (next: string) => void }) {
    const began = useRef(false);
    return (
        <Editor
            value={value}
            onChange={(next) => {
                if (!began.current) {
                    began.current = true;
                    onFirst();
                }
                onChange(next);
            }}
        />
    );
}
