import 'server-only';
import { randomUUID } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { database, pretend, type ProviderId } from './setup';

/** The accounts database: people, how they sign in, and the projects they keep online. See supabase/accounts.sql. */

export interface Person {
    id: string;
    name: string;
    email: string;
    /** They said yes to our reading the titles of their projects, to make Fyxable better. Off until they do. */
    improve: boolean;
    version: number;
}

/** Someone GitHub or Google has just vouched for. The address is one they have proved is theirs. */
export interface Vouched {
    provider: ProviderId;
    /** Their id there: it stays when they change their name or address. */
    providerId: string;
    email: string;
    name: string;
}

export interface Kept {
    id: string;
    name: string;
    at: number;
}

export type Saved = 'saved' | 'newer' | 'full';

export interface Accounts {
    signIn(who: Vouched): Promise<Person>;
    person(id: string): Promise<Person | undefined>;
    setImprove(id: string, improve: boolean): Promise<void>;
    /** Every cookie made until now stops working. */
    outEverywhere(id: string): Promise<void>;
    /** Everything about them, for good. */
    remove(id: string): Promise<void>;
    list(person: string): Promise<Kept[]>;
    read(person: string, id: string): Promise<unknown>;
    /**
     * `seen` holds the versions the sender knows. 'newer' when the one here is none of them: another computer changed it
     * since, and nothing was written. 'full' when they already keep as many as they may.
     */
    save(person: string, project: Kept, content: object, seen: number[]): Promise<Saved>;
    drop(person: string, id: string): Promise<void>;
}

export const MOST_PROJECTS = 60;

/** Never one that was used before. */
const nextVersion = () => Math.floor(Date.now() / 1000);

const pack = (content: object) => gzipSync(Buffer.from(JSON.stringify(content))).toString('base64');
const unpack = (packed: string) => JSON.parse(gunzipSync(Buffer.from(packed, 'base64'), { maxOutputLength: 20_000_000 }).toString('utf8')) as unknown;

interface PersonRow {
    id: string;
    name: string;
    email: string;
    improve: boolean;
    version: number;
}
const toPerson = (row: PersonRow): Person => ({ id: row.id, name: row.name, email: row.email, improve: row.improve, version: row.version });

function inSupabase({ url, key }: { url: string; key: string }): Accounts {
    const ask = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
        const response = await fetch(`${url}/rest/v1/${path}`, {
            method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
            headers: {
                apikey: key,
                // The older service_role key is a token and goes here too; the newer sb_secret_ keys are refused here.
                ...(key.startsWith('sb_') ? {} : { authorization: `Bearer ${key}` }),
                ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
            },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
            cache: 'no-store',
            signal: AbortSignal.timeout(10_000),
        });
        // Its message can quote the row, so only the place and the number are kept.
        if (!response.ok) throw new Error(`accounts: ${path.split('?')[0]} HTTP ${response.status}`);
        const text = await response.text();
        return (text ? JSON.parse(text) : null) as T;
    };
    const is = (value: string) => `eq.${encodeURIComponent(value)}`;
    return {
        async signIn(who) {
            const rows = await ask<PersonRow[]>('rpc/account_sign_in', { body: { p_provider: who.provider, p_provider_id: who.providerId, p_email: who.email, p_name: who.name } });
            if (!rows?.[0]) throw new Error('accounts: no person came back');
            return toPerson(rows[0]);
        },
        async person(id) {
            const rows = await ask<PersonRow[]>(`account_people?id=${is(id)}&select=id,name,email,improve,version`);
            return rows[0] && toPerson(rows[0]);
        },
        setImprove: async (id, improve) => void (await ask(`account_people?id=${is(id)}`, { method: 'PATCH', body: { improve } })),
        outEverywhere: async (id) => void (await ask(`account_people?id=${is(id)}`, { method: 'PATCH', body: { version: nextVersion() } })),
        remove: async (id) => void (await ask(`account_people?id=${is(id)}`, { method: 'DELETE' })),
        async list(person) {
            const rows = await ask<{ id: string; name: string; changed: number }[]>(`account_projects?person=${is(person)}&select=id,name,changed&order=changed.desc`);
            return rows.map((row) => ({ id: row.id, name: row.name, at: Number(row.changed) }));
        },
        async read(person, id) {
            const rows = await ask<{ content: string }[]>(`account_projects?person=${is(person)}&id=${is(id)}&select=content`);
            return rows[0] && unpack(rows[0].content);
        },
        save: (person, project, content, seen) =>
            ask<Saved>('rpc/account_save_project', { body: { p_person: person, p_id: project.id, p_name: project.name, p_changed: project.at, p_content: pack(content), p_seen: seen, p_most: MOST_PROJECTS } }),
        drop: async (person, id) => void (await ask(`account_projects?person=${is(person)}&id=${is(id)}`, { method: 'DELETE' })),
    };
}

/** The same in memory: for tests, and for working on the screens (ACCOUNTS_PRETEND). */
export function inMemory(): Accounts {
    const people = new Map<string, Person>();
    const logins = new Map<string, string>();
    const projects = new Map<string, Map<string, Kept & { content: string }>>();
    return {
        async signIn(who) {
            const login = `${who.provider}:${who.providerId}`;
            const known = people.get(logins.get(login) ?? '') ?? [...people.values()].find((p) => p.email.toLowerCase() === who.email.toLowerCase());
            const person = known ?? { id: randomUUID(), name: who.name, email: who.email, improve: false, version: 1 };
            people.set(person.id, person);
            logins.set(login, person.id);
            return { ...person };
        },
        person: async (id) => (people.has(id) ? { ...people.get(id)! } : undefined),
        async setImprove(id, improve) {
            const person = people.get(id);
            if (person) people.set(id, { ...person, improve });
        },
        async outEverywhere(id) {
            const person = people.get(id);
            if (person) people.set(id, { ...person, version: nextVersion() });
        },
        async remove(id) {
            people.delete(id);
            projects.delete(id);
            for (const [login, person] of logins) if (person === id) logins.delete(login);
        },
        list: async (person) => [...(projects.get(person)?.values() ?? [])].map(({ id, name, at }) => ({ id, name, at })).sort((a, b) => b.at - a.at),
        async read(person, id) {
            const kept = projects.get(person)?.get(id);
            return kept && unpack(kept.content);
        },
        async save(person, project, content, seen) {
            const own = projects.get(person) ?? new Map<string, Kept & { content: string }>();
            const here = own.get(project.id);
            if (!here && own.size >= MOST_PROJECTS) return 'full';
            if (here && here.at !== project.at && !seen.includes(here.at)) return 'newer';
            own.set(project.id, { ...project, content: pack(content) });
            projects.set(person, own);
            return 'saved';
        },
        drop: async (person, id) => void projects.get(person)?.delete(id),
    };
}

const kept = globalThis as { facPretendAccounts?: Accounts };

export function accounts(): Accounts | undefined {
    if (pretend()) return (kept.facPretendAccounts ??= inMemory());
    const where = database();
    return where && inSupabase(where);
}
