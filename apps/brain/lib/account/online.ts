import { newId, type Project } from '../shelf';
import { forOnline, MOST_CHARS, staysHere } from './project';

/** The page's side of an account: what it asks our server, and how work here and work online come together. */

export interface Me {
    name: string;
    email: string;
    improve: boolean;
}

export interface Kept {
    id: string;
    name: string;
    at: number;
}

/** One line of "My work": a project in this browser, online, or both. */
export interface OnShelf extends Kept {
    where: 'here' | 'online' | 'both';
}

export class Refused extends Error {
    constructor(message: string, public status: number, public newer = false) {
        super(message);
    }
}

async function ask<T>(path: string, method = 'GET', body?: string): Promise<T> {
    let response: Response;
    try {
        response = await fetch(`/api/account${path}`, { method, ...(body === undefined ? {} : { body, headers: { 'content-type': 'application/json' } }), cache: 'no-store', signal: AbortSignal.timeout(30_000) });
    } catch {
        throw new Refused('Our server could not be reached. Your work is safe in this browser.', 0);
    }
    const said = (await response.json().catch(() => ({}))) as T & { error?: string; newer?: boolean };
    if (!response.ok) throw new Refused(said.error ?? 'That did not work just now. Try again in a minute.', response.status, said.newer);
    return said;
}

export const whoAmI = () => ask<{ person: Me | null; projects?: Kept[] }>('');
export const setImprove = (improve: boolean) => ask('', 'PATCH', JSON.stringify({ improve }));
export const deleteAccount = () => ask('', 'DELETE');
export const logOut = (everywhere: boolean) => ask('/out', 'POST', JSON.stringify({ everywhere }));
export const fetchOnline = async (id: string) => ({ ...(await ask<{ project: Project }>(`/projects/${encodeURIComponent(id)}`)).project });
export const deleteOnline = (id: string) => ask(`/projects/${encodeURIComponent(id)}`, 'DELETE');

export async function saveOnline(project: Project, seen: number[]): Promise<void> {
    const body = JSON.stringify({ project: forOnline(project), seen });
    if (body.length > MOST_CHARS) throw new Refused('This project is too big to keep online. It stays in this browser.', 413);
    await ask('/projects', 'PUT', body);
}

/** Off to GitHub or Google, and back to the page that is open. */
export const signInLink = (provider: string, page: string) => `/api/account/start/${provider}?back=${encodeURIComponent(page)}`;

/** Everything there is, the last one worked on first. A project in both places is one line, called what it was called last. */
export function shelfOf(here: Project[], online: Kept[]): OnShelf[] {
    const lines = new Map<string, OnShelf>(here.map(({ id, name, at }) => [id, { id, name, at, where: 'here' }]));
    for (const { id, name, at } of online) {
        const mine = lines.get(id);
        lines.set(id, mine ? { ...(at > mine.at ? { id, name, at } : mine), where: 'both' } : { id, name, at, where: 'online' });
    }
    return [...lines.values()].sort((a, b) => b.at - a.at);
}

/** Which one to go on with when both are there: 'here', 'online', or 'both' when each was changed without the other. */
export function whichToOpen(here: Project | undefined, online: Kept | undefined): 'here' | 'online' | 'both' {
    if (!online) return 'here';
    if (!here) return 'online';
    if (online.at === here.at || online.at === here.online) return 'here';
    return here.online === here.at ? 'online' : 'both';
}

/** The one from online, as it is kept here: with the files that never left this computer. */
export function broughtHere(online: Project, here?: Project): Project {
    const own = Object.fromEntries(Object.entries(here?.files ?? {}).filter(([path]) => staysHere(path)));
    return { ...online, files: { ...online.files, ...own }, online: online.at };
}

/** What was changed here while another computer changed the same project: kept next to it, as a project of its own. */
export function besideIt(here: Project): Project {
    const { online: _known, ...rest } = here;
    return { ...rest, id: newId(), name: `${here.name.slice(0, 60)} (from this browser)` };
}
