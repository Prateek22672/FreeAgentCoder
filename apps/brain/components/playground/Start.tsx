'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { KeyPanel } from '@/components/KeyPanel';
import { Logo } from '@/components/Logo';
import { Cloud, initials } from './Account';
import { LookButton } from './LookButton';
import { type Goal, suggestGoal } from '@/lib/brief';
import type { OnShelf } from '@/lib/account/online';
import type { Account } from '@/lib/account/useAccount';
import { SITE_URL } from '@/lib/site';
import { TEMPLATES } from '@/lib/templates';
import { smallTalk } from '@/lib/webFyx';

/**
 * Fyxable's first screen: one box to say what you want in, the finished designs, and your own work. No steps and no form:
 * the kind of project is read from the words, and can be picked with one press.
 */

export interface Imported {
    name: string;
    files: Record<string, string>;
    left: number;
    map: { stack: string[]; packageManager?: string; layers: { label: string; files: number; examples: string[] }[]; important: string[]; runnable: boolean };
}

/** What Project Brain found, said as the agent's first message about an imported project. */
export function describeImport(r: Imported): string {
    const lines = [`Imported ${r.name}: ${Object.keys(r.files).length} files${r.left ? ` (${r.left} large or generated files left out)` : ''}.`];
    if (r.map.stack.length) lines.push(`Built with ${r.map.stack.join(', ')}${r.map.packageManager ? `, using ${r.map.packageManager}` : ''}.`);
    if (r.map.layers.length) lines.push(`Layers: ${r.map.layers.map((l) => `${l.label} (${l.files} files)`).join(', ')}.`);
    if (r.map.important.length) lines.push(`Start reading at ${r.map.important.slice(0, 4).join(', ')}.`);
    lines.push(r.map.runnable ? 'Press Run to start it here, or tell me what to change.' : 'It has no package.json at the root, so it cannot run in the browser, but I can still change it.');
    return lines.join('\n');
}

type Mode = Extract<Goal, 'website' | 'app' | 'ml'> | 'repo';
const MODES: { id: Mode; label: string; icon: IconName; hint: string }[] = [
    { id: 'website', label: 'Website', icon: 'layers', hint: 'A page for my bakery, with the menu and opening times' },
    { id: 'app', label: 'App', icon: 'package', hint: 'A habit tracker that works on my phone' },
    { id: 'ml', label: 'AI app', icon: 'spark', hint: 'A chatbot that answers questions about my notes' },
    { id: 'repo', label: 'From GitHub', icon: 'github', hint: 'github.com/you/your-project' },
];
const REPO = /^(?:https?:\/\/)?(?:www\.)?github\.com\/[\w.-]+\/[\w.-]+\S*$/i;

const ago = (at: number) => {
    const minutes = Math.round((Date.now() - at) / 60_000);
    if (minutes < 2) return 'just now';
    if (minutes < 60) return `${minutes} minutes ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
    const days = Math.round(hours / 24);
    return days === 1 ? 'yesterday' : `${days} days ago`;
};

export function Start({ idea, left, shelf, account, onAccount, onSaveAll, onBuild, onImport, onDesign, onOpen, onRemove }: {
    idea?: string;
    /** What is left of the day's free requests, in words. */
    left: string;
    shelf: OnShelf[];
    account: Account;
    onAccount: () => void;
    /** Puts what is only in this browser online; `step` hears how many are done. */
    onSaveAll: (step: (done: number) => void) => Promise<void>;
    onBuild: (idea: string, goal: Goal) => void;
    onImport: (imported: Imported) => void;
    onDesign: (id: string) => void;
    onOpen: (id: string) => void;
    onRemove: (id: string) => void;
}) {
    const [text, setText] = useState(idea ?? '');
    const [mode, setMode] = useState<Mode>();
    const [answer, setAnswer] = useState<{ text: string; bad?: boolean }>();
    const [importing, setImporting] = useState(false);
    const [keyOpen, setKeyOpen] = useState(false);
    const [saving, setSaving] = useState<{ done?: number; trouble?: string }>({});
    const { me, ways } = account;
    const onlyHere = me ? shelf.filter((p) => p.where === 'here').length : 0;
    /** On work.freeagentcoder.com "/" is this very page. */
    const [site, setSite] = useState('/');
    useEffect(() => {
        if (window.location.pathname === '/') setSite(SITE_URL);
    }, []);
    const box = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        // Ready to type, but not on a phone, where that would open the keyboard over the page.
        if (window.matchMedia('(pointer: fine)').matches) box.current?.focus({ preventScroll: true });
    }, []);

    const read = suggestGoal(text);
    const guessed: Mode | undefined = REPO.test(text.trim()) ? 'repo' : read.goal === 'website' || read.goal === 'app' || read.goal === 'ml' ? read.goal : undefined;
    const picked = mode ?? guessed;

    const importRepo = async (repo: string) => {
        setImporting(true);
        setAnswer(undefined);
        try {
            const response = await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ repo }) });
            const data = (await response.json()) as Imported & { error?: string };
            if (!response.ok) throw new Error(data.error ?? 'Could not import that repository.');
            onImport(data);
        } catch (error) {
            setAnswer({ text: (error as Error).message, bad: true });
            setImporting(false);
        }
    };
    const go = () => {
        const words = text.trim();
        if (importing) return;
        if (picked === 'repo') {
            if (words) void importRepo(words);
            else setAnswer({ text: 'Paste the address of a public repository on GitHub.' });
            return;
        }
        const chat = smallTalk(words);
        if (chat) {
            setAnswer({ text: chat });
            return;
        }
        onBuild(words, mode === 'website' || mode === 'app' || mode === 'ml' ? mode : read.goal);
    };

    const focusBox = (next?: Mode) => {
        setMode(next);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        box.current?.focus({ preventScroll: true });
    };

    return (
        <div className="fz-start">
            <nav className="fz-rail" aria-label="Fyxable">
                <a href={site} aria-label="FreeAgentCoder home" className="fz-rail-logo">
                    <Logo size={24} />
                </a>
                <button type="button" onClick={() => focusBox()}>
                    <svg viewBox="0 0 24 24" width={21} height={21} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                        <path d="M12 5v14M5 12h14" />
                    </svg>
                    New
                </button>
                <a href="#designs">
                    <Icon name="layers" size={20} /> Designs
                </a>
                <a href="#work">
                    <Icon name="folder" size={20} /> My work
                </a>
                <button type="button" onClick={() => focusBox('repo')}>
                    <Icon name="github" size={20} /> Import
                </button>
                <button type="button" aria-expanded={keyOpen} onClick={() => setKeyOpen(!keyOpen)}>
                    <Icon name="shield" size={20} /> My key
                </button>
                <LookButton words className="fz-rail-look" />
                {ways.length > 0 && me !== undefined && (
                    <button type="button" onClick={onAccount} className="fz-rail-me" title={me ? `Logged in as ${me.email}` : undefined}>
                        {me ? (
                            <i aria-hidden>{initials(me.name)}</i>
                        ) : (
                            <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                                <circle cx="12" cy="8" r="4" />
                                <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
                            </svg>
                        )}
                        {me ? 'Account' : 'Log in'}
                    </button>
                )}
            </nav>

            <main className="fz-start-main">
                <section className="fz-ask" aria-labelledby="fz-title">
                    <p className="fz-name">
                        <b>Fyxable</b>, the browser playground
                    </p>
                    <h1 id="fz-title">What do you want to make?</h1>
                    <form
                        className="fz-box"
                        onSubmit={(event) => {
                            event.preventDefault();
                            go();
                        }}
                    >
                        <textarea
                            ref={box}
                            rows={2}
                            value={text}
                            maxLength={4_000}
                            onChange={(event) => {
                                setText(event.target.value);
                                setAnswer(undefined);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                    event.preventDefault();
                                    go();
                                }
                            }}
                            aria-label="What you want to make"
                            placeholder={MODES.find((m) => m.id === picked)?.hint ?? MODES[0]!.hint}
                        />
                        <div className="fz-box-row">
                            <div className="fz-modes" role="group" aria-label="What kind of thing it is">
                                {MODES.map((m) => (
                                    <button key={m.id} type="button" aria-pressed={picked === m.id} onClick={() => setMode(mode === m.id ? undefined : m.id)}>
                                        <Icon name={m.icon} size={15} /> {m.label}
                                    </button>
                                ))}
                            </div>
                            <button type="submit" disabled={importing} className="fz-send">
                                {importing ? 'Reading it…' : picked === 'repo' ? 'Import' : 'Make it'} <Icon name="arrowRight" size={17} />
                            </button>
                        </div>
                    </form>
                    <p className="fz-left" role="status" data-bad={answer?.bad ? '' : undefined}>
                        {answer?.text ?? left}
                    </p>
                    {keyOpen && (
                        <div className="fz-key">
                            <KeyPanel reason="With your own free key you are not held to the free requests of this site." onSaved={() => setKeyOpen(false)} />
                        </div>
                    )}
                </section>

                <section id="work" className="fz-part" aria-labelledby="fz-work">
                    <h2 id="fz-work">My work</h2>
                    {onlyHere > 0 && (
                        <p className="fz-under" role="status">
                            {saving.trouble ?? (saving.done !== undefined ? `Saving ${saving.done + 1} of ${onlyHere + saving.done}…` : `${onlyHere} ${onlyHere === 1 ? 'project is' : 'projects are'} only in this browser.`)}{' '}
                            {saving.done === undefined && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSaving({ done: 0 });
                                        onSaveAll((done) => setSaving({ done })).then(
                                            () => setSaving({}),
                                            (error: Error) => setSaving({ trouble: error.message }),
                                        );
                                    }}
                                >
                                    {onlyHere === 1 ? 'Save it online' : 'Save them online'}
                                </button>
                            )}
                        </p>
                    )}
                    {shelf.length ? (
                        <ul className="fz-work">
                            {shelf.map((project) => (
                                <li key={project.id}>
                                    <button type="button" onClick={() => onOpen(project.id)}>
                                        <b>{project.name}</b>
                                        <span>
                                            {me && project.where !== 'here' && <Cloud done size={16} />} {ago(project.at)}
                                            {project.where === 'online' && ', online'}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`Delete ${project.name}`}
                                        title="Delete"
                                        onClick={() => {
                                            if (window.confirm(`Delete “${project.name}” ${project.where === 'here' ? 'from this browser' : project.where === 'online' ? 'from your account' : 'from this browser and from your account'}? This cannot be undone.`)) onRemove(project.id);
                                        }}
                                    >
                                        <Icon name="close" size={16} />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="fz-empty">Nothing here yet. What you make is kept in this browser, on your computer, and waits here for you.{ways.length > 0 && !me && ' Log in to have it on your other computers too.'}</p>
                    )}
                </section>

                <section id="designs" className="fz-part" aria-labelledby="fz-designs">
                    <h2 id="fz-designs">Start from a finished design</h2>
                    <p className="fz-under">They open at once and use no AI. Change the words and the colours yourself, or ask for more.</p>
                    <ul className="fz-designs">
                        {TEMPLATES.map((t) => (
                            <li key={t.id}>
                                <a
                                    href={`/fyxable?design=${t.id}`}
                                    onClick={(event) => {
                                        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                                        event.preventDefault();
                                        onDesign(t.id);
                                    }}
                                >
                                    {/* eslint-disable-next-line @next/next/no-img-element -- already the right size and format */}
                                    <img src={`/templates/${t.id}.webp`} width={720} height={960} alt="" loading="lazy" decoding="async" />
                                    <b>{t.name}</b>
                                    <span>{t.kind}</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                </section>
            </main>
        </div>
    );
}
