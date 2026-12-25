import type { Project } from '../shelf';

/** What of a project goes online, and how much of it. Used on both sides: the page sends no more than the server takes. */

/** Vercel takes 4.5 MB in one request; a project of words and code is far below this. */
export const MOST_CHARS = 3_000_000;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
/** Settings with secrets in them stay on the person's own computer. */
const PRIVATE = /(?:^|\/)\.env(?!\.(?:example|sample|template)$)(?:\.[^/]*)?$/i;

export const staysHere = (path: string) => PRIVATE.test(path);

export function forOnline({ online: _known, ...project }: Project): Project {
    return { ...project, files: Object.fromEntries(Object.entries(project.files).filter(([path]) => !staysHere(path))) };
}

/** A project someone sent, with only the parts we know, or undefined when it is not one. */
export function readSent(value: unknown): Project | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const { id, name, files, turns, at, active, brief, design } = value as Partial<Project>;
    if (typeof id !== 'string' || !ID.test(id) || typeof name !== 'string' || typeof at !== 'number' || !Number.isFinite(at) || at < 0) return undefined;
    if (!files || typeof files !== 'object' || Array.isArray(files) || !Object.values(files).every((text) => typeof text === 'string')) return undefined;
    if (!Array.isArray(turns) || !turns.every((turn) => turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string')) return undefined;
    return forOnline({
        id,
        name: name.slice(0, 120),
        files,
        turns: turns.slice(-60),
        // A clock that runs ahead would keep every later change out.
        at: Math.min(Math.floor(at), Date.now() + 60_000),
        ...(typeof active === 'string' ? { active } : {}),
        ...(typeof design === 'string' ? { design } : {}),
        ...(brief && typeof brief === 'object' ? { brief } : {}),
    });
}
