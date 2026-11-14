import { toolError, type Tool } from '@agentic/core';
import { SIGN_UP_ROUTES } from './signInCheck';

/**
 * check_api: the app's API used the way the app uses it, with no model and no browser. A test user signs up and signs
 * in, each resource is created, listed, changed and deleted, a second user must not see or touch the first one's
 * records, and signing out ends the session. Each step names the call and what came back.
 *
 * In four full-stack runs, sign-up and sign-in were checked with nine browser scripts written by guess ("Email" on the
 * home page, a "Save" button that was "Add note"); the questions underneath were always these, and each has an exact
 * answer over HTTP.
 */

export interface ResourceSpec {
    /** The list route, e.g. /api/notes; one record is at /api/notes/:id. */
    path: string;
    /** A valid body for creating one. */
    create: Record<string, unknown>;
    /** A valid change to it (optional). */
    update?: Record<string, unknown>;
}

interface Answer {
    status: number;
    json?: unknown;
    text: string;
}

const ME_ROUTES = ['/api/auth/me', '/api/me', '/api/users/me', '/api/auth/session'];
const SIGN_OUT_ROUTES = ['/api/auth/logout', '/api/auth/signout', '/api/auth/sign-out', '/api/logout', '/api/users/logout'];

/** Cookies and a token, as a browser (or the app's fetch wrapper) would keep them. */
class Session {
    private cookies = new Map<string, string>();
    bearer?: string;
    constructor(
        private readonly base: string,
        private readonly signal?: AbortSignal,
    ) {}

    async call(method: string, route: string, body?: unknown): Promise<Answer> {
        const headers: Record<string, string> = { accept: 'application/json', origin: this.base };
        if (body !== undefined) {headers['content-type'] = 'application/json';}
        if (this.cookies.size) {headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');}
        if (this.bearer) {headers.authorization = `Bearer ${this.bearer}`;}
        const signal = this.signal ? AbortSignal.any([this.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000);
        const response = await fetch(`${this.base}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal, redirect: 'manual' }).catch(
            (e: Error) => ({ status: 0, text: async () => e.message, headers: new Headers() }) as unknown as Response,
        );
        for (const cookie of response.headers.getSetCookie?.() ?? []) {
            const [pair] = cookie.split(';');
            const at = pair!.indexOf('=');
            if (at > 0) {
                const name = pair!.slice(0, at).trim();
                const value = pair!.slice(at + 1).trim();
                // A cookie set empty or expired is the server signing out.
                if (!value || /max-age=0|expires=thu, 01 jan 1970/i.test(cookie)) {this.cookies.delete(name);}
                else {this.cookies.set(name, value);}
            }
        }
        const text = await response.text().catch(() => '');
        let json: unknown;
        try {
            json = text ? JSON.parse(text) : undefined;
        } catch {
            json = undefined;
        }
        const token = tokenIn(json);
        if (token) {this.bearer = token;}
        return { status: response.status, json, text };
    }

    forget(): void {
        this.cookies.clear();
        this.bearer = undefined;
    }

    get signedIn(): boolean {
        return this.cookies.size > 0 || !!this.bearer;
    }
}

function tokenIn(json: unknown): string | undefined {
    if (!json || typeof json !== 'object') {return undefined;}
    const o = json as Record<string, unknown>;
    for (const key of ['token', 'accessToken', 'access_token', 'jwt']) {if (typeof o[key] === 'string' && (o[key] as string).length > 10) {return o[key] as string;}}
    return o.data && typeof o.data === 'object' ? tokenIn(o.data) : undefined;
}

const short = (a: Answer) => `${a.status || 'no answer'}${a.text ? ` ${a.text.replace(/\s+/g, ' ').slice(0, 140)}` : ''}`;
const ok = (a: Answer) => a.status >= 200 && a.status < 300;

/** The record in a create/read answer: { data: {...} }, { note: {...} } or the record itself. */
function recordIn(json: unknown): Record<string, unknown> | undefined {
    if (!json || typeof json !== 'object' || Array.isArray(json)) {return undefined;}
    const o = json as Record<string, unknown>;
    if ('id' in o || '_id' in o) {return o;}
    for (const v of Object.values(o)) {if (v && typeof v === 'object' && !Array.isArray(v) && ('id' in v || '_id' in v)) {return v as Record<string, unknown>;}}
    return undefined;
}

/** The list in a list answer: { data: [...] }, { items: [...] }, the first array, or the array itself. */
function listIn(json: unknown): unknown[] | undefined {
    if (Array.isArray(json)) {return json;}
    if (!json || typeof json !== 'object') {return undefined;}
    const o = json as Record<string, unknown>;
    for (const key of ['data', 'items', 'results', 'rows']) {if (Array.isArray(o[key])) {return o[key] as unknown[];}}
    return Object.values(o).find(Array.isArray) as unknown[] | undefined;
}

const idOf = (r: unknown) => (r && typeof r === 'object' ? String((r as Record<string, unknown>).id ?? (r as Record<string, unknown>)._id ?? '') : '');
const has = (list: unknown[] | undefined, id: string) => !!list?.some((r) => idOf(r) === id);

/** The checks, in order; each a line starting with ✓ or ✕. */
export async function checkApi(
    base: string,
    resources: ResourceSpec[],
    signal?: AbortSignal,
    now = Date.now(),
    /** List routes only read (diagnose finds them in app.ts): signed in they must answer a list. */
    lists: string[] = [],
): Promise<{ lines: string[]; failed: number }> {
    const lines: string[] = [];
    let failed = 0;
    const check = (passed: boolean, text: string, why = '') => {
        lines.push(`${passed ? '✓' : '✕'} ${text}${!passed && why ? `  ← ${why}` : ''}`);
        if (!passed) {failed++;}
    };
    const a = new Session(base, signal);
    const health = await a.call('GET', '/api/health');
    check(ok(health), `GET /api/health → ${short(health)}`, health.status === 0 ? 'the server is not answering at this address: start it, then check again' : 'add GET /api/health');
    if (health.status === 0) {return { lines, failed };}

    // Who is signed in, before anyone is.
    let meRoute: string | undefined;
    for (const route of ME_ROUTES) {
        const r = await a.call('GET', route);
        if (r.status === 404 || (r.status >= 200 && !r.json)) {continue;}
        meRoute = route;
        const signedOut = r.status === 401 || r.status === 403 || (ok(r) && !recordIn(r.json) && !(r.json as Record<string, unknown>)?.user);
        check(signedOut, `signed out, GET ${route} → ${short(r)}`, 'a signed-out visitor must not get a user');
        break;
    }

    // Sign up A, then B (a second account), through the app's own route.
    const signUp = async (s: Session, who: string): Promise<string | undefined> => {
        const email = `check-${who}-${now.toString(36)}@example.com`;
        for (const route of SIGN_UP_ROUTES) {
            for (const body of [{ name: `Check ${who}`, email, password: 'Check-pass-2026!' }, { email, password: 'Check-pass-2026!' }]) {
                const r = await s.call('POST', route, body);
                // A route that is not there: 404, or 401/403/405 from an app whose unknown routes sit behind sign-in.
                if ([0, 401, 403, 404, 405].includes(r.status) || (!r.json && !ok(r))) {break;}
                if (ok(r)) {
                    check(s.signedIn, `sign up ${who}: POST ${route} → ${r.status}${s.signedIn ? ` (${s.bearer ? 'token' : 'cookie'} session)` : ''}`, 'signed up, but no session came back: set the sign-in cookie (or return a token) on sign-up');
                    return route;
                }
                if (r.status !== 400 && r.status !== 422) {
                    check(false, `sign up ${who}: POST ${route} → ${short(r)}`);
                    return undefined;
                }
            }
        }
        return undefined;
    };
    const signUpRoute = await signUp(a, 'A');
    if (signUpRoute && meRoute) {
        const r = await a.call('GET', meRoute);
        const user = (r.json as Record<string, unknown>)?.user ?? recordIn(r.json);
        check(ok(r) && !!user, `signed in as A, GET ${meRoute} → ${short(r)}`, 'the session from sign-up is not accepted');
    } else if (!signUpRoute) {
        lines.push(`– no sign-up route answered (${SIGN_UP_ROUTES.slice(0, 3).join(', ')}…): records are checked without signing in`);
    }
    const b = new Session(base, signal);
    if (signUpRoute) {await signUp(b, 'B');}

    /** "$ref:/api/projects" in a body: one made there first (from that resource's own create body), its id put in. */
    const fillRefs = async (body: Record<string, unknown>, made: string[]): Promise<Record<string, unknown> | undefined> => {
        const out: Record<string, unknown> = { ...body };
        for (const [field, value] of Object.entries(body)) {
            if (typeof value !== 'string' || !value.startsWith('$ref:')) {continue;}
            const path = value.slice(5);
            const spec = resources.find((r) => r.path === path);
            const r = await a.call('POST', path, spec?.create ?? {});
            const id = idOf(recordIn(r.json));
            check(ok(r) && !!id, `A makes one to link to: POST ${path} → ${short(r)}`, spec ? '' : `give ${path} in this check_api call too, with a body that creates one`);
            if (!id) {return undefined;}
            out[field] = id;
            made.push(`${path}/${id}`);
        }
        return out;
    };

    for (const res of resources) {
        const made: string[] = [];
        const body = await fillRefs(res.create, made);
        if (!body) {continue;}
        const linked = made.length > 0;
        const created = await a.call('POST', res.path, body);
        const record = recordIn(created.json);
        const id = idOf(record);
        check(ok(created) && !!id, `A creates: POST ${res.path} → ${short(created)}`, ok(created) ? 'the answer has no id for the new record' : '');
        if (!id) {continue;}
        const listed = await a.call('GET', res.path);
        check(ok(listed) && has(listIn(listed.json), id), `A lists it: GET ${res.path} → ${listed.status}`, ok(listed) ? 'the new record is not in the list' : short(listed));
        const one = await a.call('GET', `${res.path}/${id}`);
        check(ok(one) && idOf(recordIn(one.json)) === id, `A reads it: GET ${res.path}/${id} → ${short(one)}`);
        if (res.update) {
            let changed = await a.call('PATCH', `${res.path}/${id}`, res.update);
            if (changed.status === 404 || changed.status === 405) {changed = await a.call('PUT', `${res.path}/${id}`, { ...res.create, ...res.update });}
            check(ok(changed), `A changes it: ${res.path}/${id} → ${short(changed)}`);
        }
        if (signUpRoute) {
            const bList = await b.call('GET', res.path);
            check(!has(listIn(bList.json), id), `B does not see it in GET ${res.path} → ${bList.status}`, "another user's list shows A's record: filter every query by the signed-in user");
            const bOne = await b.call('GET', `${res.path}/${id}`);
            check(bOne.status === 403 || bOne.status === 404, `B cannot read it: GET ${res.path}/${id} → ${short(bOne)}`, "another user can read A's record by its id");
            const bGone = await b.call('DELETE', `${res.path}/${id}`);
            check(bGone.status === 403 || bGone.status === 404, `B cannot delete it: DELETE ${res.path}/${id} → ${short(bGone)}`, "another user can delete A's record");
            if (linked) {
                // A link is only to one's own: B making one that links to A's record must be refused.
                const bLink = await b.call('POST', res.path, body);
                check(bLink.status === 400 || bLink.status === 403 || bLink.status === 404, `B cannot link to A's record: POST ${res.path} → ${short(bLink)}`, "another user can link to A's records: check each linked id belongs to the signed-in user");
            }
        }
        const gone = await a.call('DELETE', `${res.path}/${id}`);
        check(ok(gone), `A deletes it: DELETE ${res.path}/${id} → ${short(gone)}`);
        const after = await a.call('GET', `${res.path}/${id}`);
        check(after.status === 404 || after.status === 410, `it is gone: GET ${res.path}/${id} → ${after.status}`, 'the deleted record can still be read');
        for (const extra of made) {
            await a.call('DELETE', extra);
        }
    }

    for (const path of lists.filter((l) => !resources.some((r) => r.path === l))) {
        const mine = await a.call('GET', path);
        if (mine.status === 404 || mine.status === 405) {
            lines.push(`– GET ${path} → ${mine.status}: no list there (the router may only take other methods)`);
            continue;
        }
        // Read, not judged by its shape: a route may hold one record (a budget a month) or need parameters (?month=).
        // Only a failure of the server is a problem; a real run bent a right API into a list to please this check.
        if (mine.status === 400 || mine.status === 422) {
            lines.push(`– GET ${path} → ${mine.status}: it needs parameters, so it was not read`);
            continue;
        }
        const shape = listIn(mine.json) ? 'a list' : recordIn(mine.json) || (mine.json && typeof mine.json === 'object') ? 'one record' : 'an answer';
        check(ok(mine), `${signUpRoute ? 'signed in, ' : ''}GET ${path} → ${mine.status}${ok(mine) ? ` (${shape})` : ` ${short(mine)}`}`, 'reading it fails: read the server output for the error');
        if (signUpRoute && ok(mine)) {
            const visitor = await new Session(base, signal).call('GET', path);
            if (ok(visitor)) {lines.push(`– GET ${path} also answers a signed-out visitor (${visitor.status}): right for public data; a user's own records need requireAuth on the router`);}
        }
    }

    if (signUpRoute) {
        for (const route of SIGN_OUT_ROUTES) {
            const out = await a.call('POST', route, {});
            if (out.status === 404) {continue;}
            check(ok(out), `sign out: POST ${route} → ${short(out)}`);
            if (meRoute) {
                // A real browser drops what the server cleared; a token kept in the page is dropped by the app.
                if (a.bearer) {a.forget();}
                const me = await a.call('GET', meRoute);
                const user = (me.json as Record<string, unknown>)?.user ?? recordIn(me.json);
                check(!(ok(me) && user), `signed out, GET ${meRoute} → ${short(me)}`, 'the session still works after signing out');
            }
            break;
        }
    }
    return { lines, failed };
}

const LOCAL = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::\d+)?$/i;

/** What to do when nothing answers at the address: diagnose's own ports (4100 up) close when it finishes. */
export function notRunning(base: string): string {
    const port = Number(/:(\d+)$/.exec(base)?.[1]);
    const diagnoses = port >= 4100 && port < 4200;
    return diagnoses
        ? `Nothing answers at ${base}: port ${port} was diagnose's own server, closed when diagnose finished. Start the app (its dev command, in the background), then run check_api on the app's own API port (usually http://localhost:4000).`
        : `Nothing answers at ${base}: the server is not running there. Start it (its dev command, in the background), wait until it says it is listening, then run check_api again on the port it names.`;
}

export const checkApiTool: Tool<{ url: string; resources?: ResourceSpec[] }> = {
    name: 'check_api',
    description:
        "Check a running app's API the way the app uses it, with exact answers and no browser: health, signed out is refused, a test user signs up and is signed in, each resource you list is created, listed, read, changed and deleted, a second user cannot see, read or delete the first user's records, and signing out ends the session. Give the server's address and, for each resource, its list route and a valid body to create one (and one change). Run it once the server is up and after changing the API; fix what it marks ✕, then run it again.",
    parameters: {
        type: 'object',
        properties: {
            url: { type: 'string', description: 'The API server on this computer, e.g. http://localhost:4000' },
            resources: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        path: { type: 'string', description: 'The list route, e.g. /api/notes' },
                        create: { type: 'object', description: 'A valid body to create one, e.g. { "title": "Check", "body": "text" }. A link to another record: "$ref:/api/projects" (list that resource first, with its own create body)' },
                        update: { type: 'object', description: 'A valid change, e.g. { "title": "Changed" }' },
                    },
                    required: ['path', 'create'],
                },
            },
        },
        required: ['url'],
    },
    kind: 'network',
    label: (a) => `Check the API at ${a.url}`,
    url: (a) => a.url,
    async prepare(args, ctx) {
        const base = args.url.replace(/\/+$/, '').replace(/\/api$/, '');
        if (!LOCAL.test(base)) {return toolError('check_api checks a server on this computer only: give its address, such as http://localhost:4000.');}
        const resources = (args.resources ?? []).filter((r) => typeof r?.path === 'string' && r.path.startsWith('/'));
        return {
            run: async () => {
                const { lines, failed } = await checkApi(base, resources, ctx.signal);
                const total = lines.filter((l) => /^[✓✕]/.test(l)).length;
                // Nothing there is not a failed API: say what to do, so it is not read as a broken app.
                if (total === 1 && failed === 1 && /not answering at this address/.test(lines[0] ?? '')) {
                    return toolError(notRunning(base));
                }
                return {
                    content: `check_api ${base}: ${total - failed} of ${total} passed.\n${lines.join('\n')}${failed ? '\nFix what is marked ✕ (the arrow says why), then run check_api again.' : ''}`,
                    summary: failed ? `${failed} failed` : `${total} passed`,
                };
            },
        };
    },
};
