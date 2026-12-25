import type { Brief } from './brief';

/**
 * The person's work, kept in their own browser: every project with its files and its conversation. Nothing leaves the
 * computer from here; for who logs in, lib/account/online.ts saves a copy online. IndexedDB, because localStorage holds about 5 MB and one imported repository can be more than that.
 */

export interface Turn {
    role: 'user' | 'assistant';
    content: string;
    changed?: string[];
    model?: string;
}

export interface Project {
    id: string;
    name: string;
    files: Record<string, string>;
    active?: string;
    /** What the person asked for. */
    brief?: Brief;
    /** The finished design it started from. */
    design?: string;
    turns: Turn[];
    /** When it last changed. */
    at: number;
    /** Which version of it is saved online (its `at`), as far as this browser knows. Only for who is logged in. */
    online?: number;
}

const NAME = 'fyxable';
const STORE = 'projects';
/** Where the one project was kept before there was a shelf. Read once, and left where it is. */
const OLD = 'fac.playground.v1';
const OLD_CHAT = 'fac.playground.chat.v1';
const MOVED = 'fac.playground.moved';

let opened: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
    opened ??= new Promise((resolve, reject) => {
        const request = indexedDB.open(NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('The browser has no storage to offer.'));
        request.onblocked = () => reject(new Error('Another tab is holding the storage.'));
    });
    opened.catch(() => (opened = undefined));
    return opened;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await open();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = work(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('Could not be saved.'));
    });
}

export const newId = () => crypto.randomUUID().slice(0, 8);

export const saveProject = (project: Project) => run('readwrite', (store) => store.put(project)).then(() => undefined);
export const readProject = (id: string) => run<Project | undefined>('readonly', (store) => store.get(id) as IDBRequest<Project | undefined>);
export const removeProject = (id: string) => run('readwrite', (store) => store.delete(id)).then(() => undefined);

/** Every project, the last one worked on first. The one from before the shelf is put on it the first time. */
export async function listProjects(): Promise<Project[]> {
    await moveOld();
    const all = await run<Project[]>('readonly', (store) => store.getAll() as IDBRequest<Project[]>);
    return all.sort((a, b) => b.at - a.at);
}

async function moveOld(): Promise<void> {
    let old: { name?: string; files?: Record<string, string>; active?: string; brief?: Brief } | undefined;
    let turns: Turn[] = [];
    try {
        if (localStorage.getItem(MOVED)) return;
        old = JSON.parse(localStorage.getItem(OLD) ?? 'null') ?? undefined;
        turns = JSON.parse(localStorage.getItem(OLD_CHAT) ?? '[]') as Turn[];
    } catch {
        return;
    }
    if (old?.files && Object.keys(old.files).length) {
        // The same id every time: two tabs that open together put one project on the shelf, not two.
        await saveProject({ id: 'first', name: old.name || 'My project', files: old.files, active: old.active, brief: old.brief, turns: Array.isArray(turns) ? turns : [], at: Date.now() });
    }
    try {
        localStorage.setItem(MOVED, '1');
    } catch {
        // It is on the shelf; at worst it is put there again.
    }
}
