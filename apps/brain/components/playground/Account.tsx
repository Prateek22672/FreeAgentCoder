'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import type { Account } from '@/lib/account/useAccount';

/** Logging in, and the account once logged in: one small window, opened from the menu and from "Save online". */

/** Google's own mark, in its own colours: their rules ask for it as it is. */
const GoogleMark = () => (
    <svg viewBox="0 0 48 48" width={20} height={20} aria-hidden>
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
);
const GithubMark = () => (
    <svg viewBox="0 0 16 16" width={20} height={20} fill="currentColor" aria-hidden>
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
);
const WAYS = { github: { name: 'GitHub', mark: GithubMark }, google: { name: 'Google', mark: GoogleMark } } as const;

export const initials = (name: string) =>
    name
        .split(/[\s._-]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => [...word][0]!.toUpperCase())
        .join('') || '?';

function Window({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const shown = dialog.current;
        shown?.showModal();
        return () => shown?.close();
    }, []);
    return (
        <dialog
            ref={dialog}
            className="fz-window"
            aria-label={label}
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
            onPointerDown={(event) => event.target === event.currentTarget && onClose()}
        >
            <div>
                <button type="button" className="fz-window-close" onClick={onClose} aria-label="Close">
                    <Icon name="close" size={18} />
                </button>
                {children}
            </div>
        </dialog>
    );
}

export function AccountWindow({ account, onClose }: { account: Account; onClose: () => void }) {
    const [going, setGoing] = useState<string>();
    const [trouble, setTrouble] = useState<string>();
    const { me, online, ways } = account;

    const doing = (what: string, work: () => Promise<void>, close = true) => {
        setGoing(what);
        setTrouble(undefined);
        work().then(
            () => {
                setGoing(undefined);
                if (close) onClose();
            },
            (error: Error) => {
                setGoing(undefined);
                setTrouble(error.message);
            },
        );
    };

    if (!me) {
        return (
            <Window label="Log in" onClose={onClose}>
                <h2>Log in to Fyxable</h2>
                <p>Your projects are saved online, so you can carry on with them on any computer.</p>
                <div className="fz-ways">
                    {ways.map((way) => {
                        const { name, mark: Mark } = WAYS[way];
                        return (
                            <button key={way} type="button" disabled={Boolean(going)} onClick={() => doing(way, () => account.logIn(way), false)}>
                                <Mark /> {going === way ? `Going to ${name}…` : `Continue with ${name}`}
                            </button>
                        );
                    })}
                </div>
                {trouble && <p role="alert" data-bad="">{trouble}</p>}
                <small>
                    We keep your name, your email address and the projects you work on while logged in. API keys and .env files are never saved. <a href="/privacy#accounts">More about privacy</a>
                </small>
            </Window>
        );
    }

    return (
        <Window label="Your account" onClose={onClose}>
            <div className="fz-me">
                <i aria-hidden>{initials(me.name)}</i>
                <div>
                    <h2>{me.name}</h2>
                    <p>{me.email}</p>
                </div>
            </div>
            <p>{online.length ? `${online.length} ${online.length === 1 ? 'project is' : 'projects are'} saved online.` : 'Nothing is saved online yet. The next thing you make will be.'}</p>
            <label className="fz-tick">
                <input type="checkbox" checked={me.improve} onChange={(event) => void account.improve(event.target.checked)} />
                <span>
                    Help improve Fyxable
                    <small>We may read the titles of your projects, without your name, to see what people make. Never what is in them.</small>
                </span>
            </label>
            {trouble && <p role="alert" data-bad="">{trouble}</p>}
            <div className="fz-out">
                <button type="button" disabled={Boolean(going)} onClick={() => doing('out', () => account.logOut('here'))}>
                    {going === 'out' ? 'Logging out…' : 'Log out'}
                </button>
                <button
                    type="button"
                    disabled={Boolean(going)}
                    title="For a computer that is not yours"
                    onClick={() => {
                        if (window.confirm('Log out, and take your API keys and the projects that are saved online off this browser? They stay online. Projects that are only here stay here.')) doing('clear', () => account.logOut('and-clear'));
                    }}
                >
                    {going === 'clear' ? 'Clearing…' : 'Log out and clear this browser'}
                </button>
                <button type="button" disabled={Boolean(going)} onClick={() => doing('all', () => account.logOut('everywhere'))}>
                    {going === 'all' ? 'Logging out…' : 'Log out on all computers'}
                </button>
                <button
                    type="button"
                    data-bad=""
                    disabled={Boolean(going)}
                    onClick={() => {
                        if (window.confirm('Delete your account and every project saved online? This cannot be undone. Projects in this browser stay here.')) doing('delete', () => account.deleteMe());
                    }}
                >
                    {going === 'delete' ? 'Deleting…' : 'Delete my account'}
                </button>
            </div>
        </Window>
    );
}

/** In the bar over an open project: where it is saved, or the way to have it saved online. */
export function SavedMark({ account, onAsk }: { account: Account; onAsk: () => void }) {
    if (!account.ways.length || account.me === undefined) return null;
    if (!account.me) {
        return (
            <button type="button" className="fz-save" onClick={onAsk} title="Log in to have this project on your other computers too">
                <Cloud /> <span>Save online</span>
            </button>
        );
    }
    const { saved } = account;
    if (!saved) return null;
    const words = { saving: 'Saving…', saved: 'Saved online', waiting: 'Not online yet', here: 'In this browser only' }[saved.is];
    return (
        <button type="button" className="fz-save" data-is={saved.is} onClick={onAsk} title={saved.why ?? `Logged in as ${account.me.email}`}>
            <Cloud done={saved.is === 'saved'} /> <span role="status">{words}</span>
        </button>
    );
}

export function Cloud({ done = false, size = 17 }: { done?: boolean; size?: number }) {
    return (
        <svg viewBox="0 0 20 20" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5.6 15.5a3.6 3.6 0 0 1-.5-7.2 5 5 0 0 1 9.6-.6 3.9 3.9 0 0 1-.3 7.8z" />
            {done ? <path d="m7.7 11.3 1.7 1.7 3-3.2" /> : <path d="M10 13.2V9.4M8.3 11 10 9.3l1.7 1.7" />}
        </svg>
    );
}
