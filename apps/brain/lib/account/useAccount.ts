'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { forgetKeys } from '../keys';
import { listProjects, readProject, removeProject, saveProject, type Project } from '../shelf';
import { besideIt, broughtHere, deleteAccount, deleteOnline, fetchOnline, logOut, Refused, saveOnline, setImprove, signInLink, whichToOpen, whoAmI, type Kept, type Me } from './online';
import type { ProviderId } from './setup';
import { TOKEN as GITHUB_TOKEN } from '@/components/playground/GithubExport';

/**
 * The person's account on the page. While they are logged in, the project that is open is saved online a few seconds after
 * each change, and what another computer changed is taken over when they come back to this one. This browser always keeps
 * its own copy, so nothing here ever stands between them and their work: when the server is away, it waits and tries again.
 */

/** How long after the last change it goes online. */
const AFTER = 4_000;
const TRY_AGAIN = 20_000;

/** Where the open project stands. 'here': it stays in this browser, and `why` says the reason. */
export interface Saved {
    is: 'saving' | 'saved' | 'waiting' | 'here';
    why?: string;
}

export interface Account {
    ways: ProviderId[];
    /** Undefined until we know; null when nobody is logged in. */
    me: Me | null | undefined;
    online: Kept[];
    saved: Saved | undefined;
    /** Off to GitHub or Google, with the open project kept first. */
    logIn(way: ProviderId): Promise<void>;
    logOut(how: 'here' | 'everywhere' | 'and-clear'): Promise<void>;
    improve(yes: boolean): Promise<void>;
    deleteMe(): Promise<void>;
    /** The project to open, from here or from online, whichever is the later. */
    open(id: string): Promise<Project | undefined>;
    /** Puts projects that are only in this browser online, one after another. */
    saveAll(projects: Project[], step: (done: number) => void): Promise<void>;
    remove(id: string): Promise<void>;
    /** Saves the open project online now instead of in a few seconds. */
    flush(): void;
}

export function useAccount({ ways, project, touched, replace, refresh, say }: {
    ways: ProviderId[];
    project: Project | undefined;
    /** Whether they did something with it: only then is it theirs. */
    touched: RefObject<boolean>;
    /** Changes the open project, when it is still this one, without that counting as the person's change. */
    replace: (id: string, next: (now: Project) => Project) => void;
    /** Reads the browser's shelf again. */
    refresh: () => void;
    say: (notice: string) => void;
}): Account {
    const [me, setMe] = useState<Me | null>();
    const [online, setOnline] = useState<Kept[]>([]);
    const [saved, setSaved] = useState<Saved>();
    const [again, setAgain] = useState(0);
    const on = ways.length > 0;

    const open = useRef(project);
    open.current = project;
    const known = useRef(online);
    known.current = online;
    /** Versions sent from here, whether or not an answer came back: finding one of them online is no surprise. */
    const sent = useRef(new Map<string, number[]>());
    const busy = useRef<Promise<void>>(Promise.resolve());

    const note = useCallback((kept: Kept) => {
        known.current = [kept, ...known.current.filter((k) => k.id !== kept.id)];
        setOnline(known.current);
    }, []);

    /** Both were changed: the one from online takes its place, and this browser's stays beside it. */
    const keepBoth = useCallback(
        async (here: Project): Promise<Project> => {
            const theirs = broughtHere(await fetchOnline(here.id), here);
            const mine = besideIt(here);
            await saveProject(mine);
            await saveProject(theirs);
            note(theirs);
            refresh();
            say(`This project was changed on another computer too. That version is open now, and yours is kept in “My work” as “${mine.name}”.`);
            return theirs;
        },
        [note, refresh, say],
    );

    const send = useCallback(
        async (next: Project): Promise<void> => {
            const before = sent.current.get(next.id) ?? [];
            sent.current.set(next.id, [...before, next.at].slice(-15));
            try {
                await saveOnline(next, [...(next.online === undefined ? [] : [next.online]), ...before]);
            } catch (error) {
                if (!(error instanceof Refused && error.newer)) throw error;
                const theirs = await keepBoth(open.current?.id === next.id ? open.current : next);
                replace(next.id, () => theirs);
                return;
            }
            note({ id: next.id, name: next.name, at: next.at });
            // What is on the shelf learns which version is online, without that counting as a change.
            if (open.current?.id === next.id) replace(next.id, (now) => ({ ...now, online: next.at }));
            else {
                const here = await readProject(next.id).catch(() => undefined);
                if (here) await saveProject({ ...here, online: next.at }).catch(() => undefined);
            }
        },
        [keepBoth, note, replace],
    );

    /** One at a time, so an earlier version never arrives after a later one. */
    const inTurn = useCallback((work: () => Promise<void>): Promise<void> => {
        const turn = busy.current.then(work);
        busy.current = turn.catch(() => undefined);
        return turn;
    }, []);

    const trouble = useCallback(
        (error: unknown) => {
            const { message, status } = error instanceof Refused ? error : new Refused('Not saved online just now.', 0);
            if (status === 401) {
                setMe(null);
                setOnline([]);
                setSaved(undefined);
                say('You were logged out. Your work is safe in this browser; log in again to keep saving it online.');
            } else if (status === 409 || status === 413 || status === 400) setSaved({ is: 'here', why: message });
            else {
                setSaved({ is: 'waiting', why: message });
                window.setTimeout(() => setAgain((n) => n + 1), TRY_AGAIN);
            }
        },
        [say],
    );

    const save = useCallback(
        (next: Project) =>
            inTurn(async () => {
                if (next.online === next.at) return;
                if (known.current.some((k) => k.id === next.id && k.at === next.at)) return replace(next.id, (now) => ({ ...now, online: next.at }));
                await send(next);
            }).then(() => {
                const now = open.current;
                if (now?.id === next.id && now.at === next.at) setSaved({ is: 'saved' });
            }, trouble),
        [inTurn, replace, send, trouble],
    );

    /** Looks what is online now, and takes over what another computer did to the open project. */
    const look = useCallback(async () => {
        const said = await whoAmI();
        setMe(said.person);
        known.current = said.projects ?? [];
        setOnline(known.current);
        const here = open.current;
        const there = known.current.find((k) => k.id === here?.id);
        if (!said.person || !here || !there || !touched.current) return;
        const which = whichToOpen(here, there);
        if (which === 'here') return;
        const theirs = which === 'both' ? await keepBoth(here) : broughtHere(await fetchOnline(here.id), here);
        await saveProject(theirs);
        replace(here.id, () => theirs);
    }, [keepBoth, replace, touched]);

    useEffect(() => {
        if (!on) return;
        const answer = new URLSearchParams(window.location.search);
        const signin = answer.get('signin');
        if (signin) {
            answer.delete('signin');
            window.history.replaceState(null, '', `${window.location.pathname}${answer.size ? `?${answer}` : ''}`);
            say(
                signin === 'cancelled'
                    ? 'You were not logged in. Everything here works without an account too.'
                    : signin === 'address'
                      ? 'That account has no confirmed email address. Confirm it there first, or log in with the other one.'
                      : 'Logging in did not work this time. Please try once more.',
            );
        }
        look().catch(() => setMe(null));
        const back = () => {
            if (document.visibilityState === 'visible') void look().catch(() => undefined);
        };
        document.addEventListener('visibilitychange', back);
        return () => document.removeEventListener('visibilitychange', back);
    }, [look, on, say]);

    const loggedIn = Boolean(me);
    useEffect(() => {
        if (!loggedIn || !project || !touched.current) {
            setSaved(undefined);
            return;
        }
        if (project.online === project.at) {
            setSaved({ is: 'saved' });
            return;
        }
        // Another computer changed it, and this one has not taken that over yet.
        if (whichToOpen(project, known.current.find((k) => k.id === project.id)) !== 'here') {
            void look().catch(() => undefined);
            return;
        }
        setSaved({ is: 'saving' });
        const timer = window.setTimeout(() => void save(project), AFTER);
        const leaving = () => {
            if (document.visibilityState === 'hidden') void save(project);
        };
        document.addEventListener('visibilitychange', leaving);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', leaving);
        };
    }, [again, loggedIn, look, project, save, touched]);

    return useMemo<Account>(
        () => ({
            ways,
            me: on ? me : null,
            online,
            saved,
            async logIn(way) {
                const here = open.current;
                if (here && touched.current) await saveProject(here).catch(() => undefined);
                window.location.assign(signInLink(way, `${window.location.pathname}${window.location.search}`));
            },
            async logOut(how) {
                if (open.current && touched.current && how !== 'everywhere') await save(open.current);
                await logOut(how === 'everywhere');
                if (how === 'and-clear') {
                    // Only what is safely online: work that never got there stays.
                    for (const here of await listProjects()) if (here.online === here.at) await removeProject(here.id);
                    forgetKeys();
                    window.localStorage.removeItem(GITHUB_TOKEN);
                    window.location.assign(window.location.pathname);
                    return;
                }
                setMe(null);
                setOnline([]);
            },
            async improve(yes) {
                setMe((now) => now && { ...now, improve: yes });
                await setImprove(yes).catch((error: Error) => {
                    setMe((now) => now && { ...now, improve: !yes });
                    say(error.message);
                });
            },
            async deleteMe() {
                await deleteAccount();
                setMe(null);
                setOnline([]);
            },
            async open(id) {
                const here = await readProject(id).catch(() => undefined);
                const there = known.current.find((k) => k.id === id);
                const which = whichToOpen(here, there);
                if (which === 'here') return here;
                try {
                    if (which === 'both') return await keepBoth(here!);
                    const theirs = broughtHere(await fetchOnline(id), here);
                    await saveProject(theirs).catch(() => undefined);
                    return theirs;
                } catch (error) {
                    say(here ? 'The later version online could not be reached, so this is the one from this browser.' : (error as Error).message);
                    return here;
                }
            },
            async saveAll(projects, step) {
                for (const [i, next] of projects.entries()) {
                    step(i);
                    await inTurn(() => send(next));
                }
            },
            async remove(id) {
                if (known.current.some((k) => k.id === id)) {
                    await deleteOnline(id);
                    known.current = known.current.filter((k) => k.id !== id);
                    setOnline(known.current);
                }
                await removeProject(id);
            },
            flush() {
                if (me && open.current && touched.current) void save(open.current);
            },
        }),
        [inTurn, keepBoth, me, on, online, save, saved, say, send, touched, ways],
    );
}
