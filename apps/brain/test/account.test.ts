import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));

const store = vi.hoisted(() => ({ now: undefined as unknown }));
vi.mock('@/lib/account/people', async (actual) => {
    const real = await actual<typeof import('@/lib/account/people')>();
    return { ...real, accounts: () => store.now };
});

import { inMemory, MOST_PROJECTS, type Accounts } from '@/lib/account/people';
import { besideIt, broughtHere, shelfOf, whichToOpen } from '@/lib/account/online';
import { forOnline, MOST_CHARS, readSent, staysHere } from '@/lib/account/project';
import { signInAddress, whoCameBack, NoProvenAddress, type Started } from '@/lib/account/providers';
import { seal, unseal } from '@/lib/account/session';
import { cookieDomain, fromOurPage, safeBack, signInWith } from '@/lib/account/setup';
import { DELETE as deleteMe, GET as me, PATCH as patchMe } from '@/app/api/account/route';
import { GET as start } from '@/app/api/account/start/[provider]/route';
import { GET as back } from '@/app/api/account/back/[provider]/route';
import { POST as out } from '@/app/api/account/out/route';
import { PUT as save } from '@/app/api/account/projects/route';
import { DELETE as drop, GET as read } from '@/app/api/account/projects/[id]/route';

const HERE = 'http://localhost:3000';
const SECRET = 's'.repeat(40);
const KEYS = { id: 'our-id', secret: 'our-secret' };
const kept = () => store.now as Accounts;

beforeEach(() => {
    store.now = inMemory();
    for (const [name, value] of Object.entries({ ACCOUNTS_SECRET: SECRET, ACCOUNTS_SUPABASE_URL: 'https://x.supabase.co', ACCOUNTS_SUPABASE_KEY: 'k', GITHUB_SIGNIN_ID: KEYS.id, GITHUB_SIGNIN_SECRET: KEYS.secret, GOOGLE_SIGNIN_ID: KEYS.id, GOOGLE_SIGNIN_SECRET: KEYS.secret, ACCOUNTS_PRETEND: '' })) vi.stubEnv(name, value);
});
afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

/** A browser, as far as cookies go. */
function browser() {
    const jar = new Map<string, string>();
    const request = (path: string, init: RequestInit & { origin?: string | null } = {}) => {
        const { origin = HERE, ...rest } = init;
        return new Request(`${HERE}${path}`, { ...rest, headers: { host: 'localhost:3000', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(origin ? { origin } : {}) } });
    };
    const keep = <T extends Response>(response: T): T => {
        for (const line of response.headers.getSetCookie()) {
            const [name, value] = [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).split(';')[0]!];
            if (value && !/max-age=0/i.test(line)) jar.set(name, value);
            else jar.delete(name);
        }
        return response;
    };
    return { jar, request, keep };
}
type Browser = ReturnType<typeof browser>;
const at = <T extends object>(params: T) => ({ params: Promise.resolve(params) });

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** GitHub, as it answers when all is well. */
function github(more: { emails?: unknown; token?: unknown; id?: number; email?: string } = {}) {
    return vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
        const to = String(url);
        if (to.includes('access_token')) return answer(more.token ?? { access_token: 'gh-token' });
        if (to.endsWith('/user')) return answer({ id: more.id ?? 7, login: 'ann', name: 'Ann' });
        return answer(more.emails ?? [{ email: 'old@example.com', primary: false, verified: true }, { email: more.email ?? 'ann@example.com', primary: true, verified: true }]);
    });
}
const googleSays = (claims: object) => answer({ id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x` });

async function signIn(b: Browser, page = '/fyxable', answers = github()): Promise<Response> {
    const off = b.keep(await start(b.request(`/api/account/start/github?back=${encodeURIComponent(page)}`), at({ provider: 'github' })));
    const state = new URL(off.headers.get('location')!).searchParams.get('state')!;
    vi.stubGlobal('fetch', answers);
    return b.keep(await back(b.request(`/api/account/back/github?code=abc&state=${state}`), at({ provider: 'github' })));
}
const person = async (b: Browser) => ((await (await me(b.request('/api/account'))).json()) as { person: { name: string; email: string; improve: boolean } | null }).person;
const project = (id = 'one', when = 1000, files: Record<string, string> = { 'index.html': '<h1>Hi</h1>' }) => ({ id, name: `Project ${id}`, files, turns: [{ role: 'user', content: 'a page' }], at: when });
const put = (b: Browser, body: unknown, { origin, seen = [] }: { origin?: string | null; seen?: number[] } = {}) =>
    save(b.request('/api/account/projects', { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify({ project: body, seen }), ...(origin === undefined ? {} : { origin }) }));
const online = async (b: Browser) => ((await (await me(b.request('/api/account'))).json()) as { projects?: unknown[] }).projects;

describe('signing in, from the button to the page they were on', () => {
    it('sends them to GitHub with a state and a proof, and brings them back signed in', async () => {
        const b = browser();
        const off = b.keep(await start(b.request('/api/account/start/github?back=%2Ffyxable%3Fp%3Dabc'), at({ provider: 'github' })));
        const to = new URL(off.headers.get('location')!);
        expect(to.origin + to.pathname).toBe('https://github.com/login/oauth/authorize');
        expect(to.searchParams.get('redirect_uri')).toBe(`${HERE}/api/account/back/github`);
        expect(to.searchParams.get('scope')).toBe('read:user user:email');
        expect(b.jar.has('fac_signing_in')).toBe(true);

        const answers = github();
        const home = await signIn(b, '/fyxable?p=abc', answers);
        expect(home.headers.get('location')).toBe(`${HERE}/fyxable?p=abc`);
        expect(b.jar.has('fac_signing_in')).toBe(false);
        expect(await person(b)).toEqual({ name: 'Ann', email: 'ann@example.com', improve: false });
        // The proof they are given back is the one whose print went along on the way out.
        const sent = new URLSearchParams(String(answers.mock.calls[0]![1]!.body));
        expect(sent.get('code_verifier')).toMatch(/^[\w-]{43}$/);
        expect(sent.get('client_secret')).toBe(KEYS.secret);
    });

    it('sets a cookie scripts cannot read, with nothing personal in it', async () => {
        const b = browser();
        const line = (await signIn(b)).headers.getSetCookie().find((c) => c.startsWith('fac_account='))!;
        expect(line).toMatch(/HttpOnly/i);
        expect(line).toMatch(/SameSite=lax/i);
        const body = Buffer.from(b.jar.get('fac_account')!.split('.')[0]!, 'base64url').toString();
        expect(body).not.toMatch(/ann|example/i);
    });

    it('refuses an answer to a sign-in that did not begin in this browser', async () => {
        const mine = browser();
        const other = browser();
        const off = other.keep(await start(other.request('/api/account/start/github'), at({ provider: 'github' })));
        const state = new URL(off.headers.get('location')!).searchParams.get('state')!;
        const asked = vi.fn();
        vi.stubGlobal('fetch', asked);
        for (const query of [`code=abc&state=${state}`, 'code=abc', 'code=abc&state=']) {
            const home = mine.keep(await back(mine.request(`/api/account/back/github?${query}`), at({ provider: 'github' })));
            expect(new URL(home.headers.get('location')!).searchParams.get('signin')).toBe('failed');
        }
        // Begun with GitHub, answered as if it were Google.
        await back(other.request(`/api/account/back/google?code=abc&state=${state}`), at({ provider: 'google' }));
        expect(asked).not.toHaveBeenCalled();
        expect(await person(mine)).toBeNull();
    });

    it('refuses one that took more than ten minutes, and a state from an earlier try', async () => {
        const b = browser();
        const first = b.keep(await start(b.request('/api/account/start/github'), at({ provider: 'github' })));
        const early = new URL(first.headers.get('location')!).searchParams.get('state')!;
        const second = b.keep(await start(b.request('/api/account/start/github'), at({ provider: 'github' })));
        const state = new URL(second.headers.get('location')!).searchParams.get('state')!;
        vi.stubGlobal('fetch', github());
        const land = async (s: string) => new URL((await back(b.request(`/api/account/back/github?code=abc&state=${s}`), at({ provider: 'github' }))).headers.get('location')!).searchParams.get('signin');
        expect(await land(early)).toBe('failed');
        vi.useFakeTimers({ now: Date.now() + 11 * 60_000, toFake: ['Date'] });
        expect(await land(state)).toBe('failed');
    });

    it('says what happened when they press Cancel, have no proven address, or GitHub is down', async () => {
        const land = async (b: Browser, query: string, answers: unknown) => {
            const off = b.keep(await start(b.request('/api/account/start/github?back=%2Ffyxable%3Fp%3Dx'), at({ provider: 'github' })));
            const state = new URL(off.headers.get('location')!).searchParams.get('state')!;
            vi.stubGlobal('fetch', answers);
            return new URL(b.keep(await back(b.request(`/api/account/back/github?state=${state}&${query}`), at({ provider: 'github' }))).headers.get('location')!);
        };
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const cancelled = await land(browser(), 'error=access_denied', vi.fn());
        expect([cancelled.searchParams.get('p'), cancelled.searchParams.get('signin')]).toEqual(['x', 'cancelled']);
        expect((await land(browser(), 'code=a', github({ emails: [{ email: 'a@example.com', primary: true, verified: false }] }))).searchParams.get('signin')).toBe('address');
        expect((await land(browser(), 'code=a', vi.fn(async () => answer({}, 503)))).searchParams.get('signin')).toBe('failed');
        expect((await land(browser(), 'code=a', github({ token: { error: 'bad_verification_code' } }))).searchParams.get('signin')).toBe('failed');
        quiet.mockRestore();
    });

    it('stays hidden until the database, the secret and the keys are all there', async () => {
        expect(signInWith()).toEqual(['github', 'google']);
        vi.stubEnv('GOOGLE_SIGNIN_SECRET', '');
        expect(signInWith()).toEqual(['github']);
        vi.stubEnv('ACCOUNTS_SECRET', 'too-short');
        expect(signInWith()).toEqual([]);
        const b = browser();
        const off = await start(b.request('/api/account/start/github'), at({ provider: 'github' }));
        expect(off.headers.get('location')).toBe(`${HERE}/fyxable`);
        expect(await person(b)).toBeNull();
    });

    it('never signs a pretend person in on a deployment', () => {
        vi.stubEnv('ACCOUNTS_PRETEND', '1');
        vi.stubEnv('ACCOUNTS_SECRET', '');
        expect(signInWith()).toEqual(['github', 'google']);
        vi.stubEnv('NODE_ENV', 'production');
        expect(signInWith()).toEqual([]);
    });
});

describe('what GitHub and Google say', () => {
    const started: Started = { provider: 'google', state: 'st', verifier: 'v'.repeat(43), nonce: 'nn', back: HERE, at: 0 };
    const good = { iss: 'https://accounts.google.com', aud: KEYS.id, nonce: 'nn', exp: Date.now() / 1000 + 100, sub: 'g1', email: 'ann@example.com', email_verified: true, name: 'Ann' };
    const google = (claims: object) => whoCameBack(KEYS, 'code', started, 'cb', vi.fn(async () => googleSays(claims)) as unknown as typeof fetch);

    it('gives Google the print of the proof, never the proof', () => {
        const to = new URL(signInAddress(KEYS, started, 'https://www.freeagentcoder.com/api/account/back/google'));
        expect(to.searchParams.get('code_challenge')).toBe(createHash('sha256').update(started.verifier).digest('base64url'));
        expect(to.searchParams.get('code_challenge_method')).toBe('S256');
        expect(to.searchParams.get('nonce')).toBe('nn');
        expect(to.toString()).not.toContain(started.verifier);
        expect(to.toString()).not.toContain(KEYS.secret);
    });
    it('takes a good answer', async () => {
        expect(await google(good)).toEqual({ provider: 'google', providerId: 'g1', email: 'ann@example.com', name: 'Ann' });
    });
    it.each([
        ['made for another site', { aud: 'someone-else' }],
        ['from someone else', { iss: 'https://accounts.example.com' }],
        ['used before', { nonce: 'older' }],
        ['too old', { exp: 1 }],
        ['about nobody', { sub: undefined }],
    ])('refuses an answer %s', async (_what, change) => {
        await expect(google({ ...good, ...change })).rejects.toThrow('not for us');
    });
    it('wants a proven address', async () => {
        await expect(google({ ...good, email_verified: false })).rejects.toBeInstanceOf(NoProvenAddress);
    });
    it('takes the main address of a GitHub account, or another proven one', async () => {
        const ask = (emails: unknown) => whoCameBack(KEYS, 'code', { ...started, provider: 'github' }, 'cb', github({ emails }) as unknown as typeof fetch);
        expect((await ask(undefined)).email).toBe('ann@example.com');
        expect((await ask([{ email: 'main@example.com', primary: true, verified: false }, { email: 'b@example.com', primary: false, verified: true }])).email).toBe('b@example.com');
    });
});

describe('the cookie and the addresses', () => {
    it('refuses one that was changed, signed with another secret, or made for something else', () => {
        const sealed = seal('session', { p: 'a' }, SECRET);
        expect(unseal('session', sealed, SECRET)).toEqual({ p: 'a' });
        const forged = `${Buffer.from(JSON.stringify({ p: 'b' })).toString('base64url')}.${sealed.split('.')[1]}`;
        for (const [purpose, value, secret] of [['session', forged, SECRET], ['session', sealed, 'o'.repeat(40)], ['signing-in', sealed, SECRET], ['session', `${sealed}.x`, SECRET], ['session', '', SECRET], ['session', undefined, SECRET]] as const) {
            expect(unseal(purpose, value, secret)).toBeUndefined();
        }
    });
    it('only ever goes back to a page of ours', () => {
        const request = new Request(`${HERE}/x`);
        expect(safeBack('/fyxable?design=a', request)).toBe(`${HERE}/fyxable?design=a`);
        expect(safeBack('https://work.freeagentcoder.com/?p=1', request)).toBe('https://work.freeagentcoder.com/?p=1');
        for (const bad of ['https://evil.example', '//evil.example/x', '/\\evil.example', 'javascript:alert(1)', 'https://work.freeagentcoder.com.evil.example/', 'https://www.freeagentcoder.com@evil.example/', '/api/account/out', ' /fyxable', '', null, `/${'a'.repeat(600)}`]) {
            expect(safeBack(bad, request)).toBe(`${HERE}/fyxable`);
        }
    });
    it('is one sign-in for www and work, and this host alone anywhere else', () => {
        expect(cookieDomain(new Request(`${HERE}/x`))).toBeUndefined();
        vi.stubEnv('NODE_ENV', 'production');
        expect(cookieDomain(new Request('https://work.freeagentcoder.com/x'))).toBe('freeagentcoder.com');
    });
    it('knows a request from our own page', () => {
        const from = (origin?: string) => fromOurPage(new Request('https://work.freeagentcoder.com/api', { headers: { host: 'work.freeagentcoder.com', ...(origin ? { origin } : {}) } }));
        expect(from('https://work.freeagentcoder.com')).toBe(true);
        for (const bad of [undefined, 'null', 'https://evil.example', 'https://evil.freeagentcoder.com']) expect(from(bad)).toBe(false);
    });
});

describe('projects online', () => {
    it('are kept for the person alone, and come back whole', async () => {
        const ann = browser();
        const bob = browser();
        await signIn(ann);
        await signIn(bob, '/fyxable', github({ id: 8, email: 'bob@example.com' }));
        expect((await put(ann, project())).status).toBe(200);
        expect(await online(ann)).toEqual([{ id: 'one', name: 'Project one', at: 1000 }]);
        expect(((await (await read(ann.request('/x'), at({ id: 'one' }))).json()) as { project: unknown }).project).toEqual(project());
        expect(await online(bob)).toEqual([]);
        expect((await read(bob.request('/x'), at({ id: 'one' }))).status).toBe(404);
        await drop(bob.request('/x', { method: 'DELETE' }), at({ id: 'one' }));
        expect(await kept().list((await kept().signIn({ provider: 'github', providerId: '7', email: 'ann@example.com', name: '' })).id)).toHaveLength(1);
    });
    it('want a login, and a request from our own page', async () => {
        const b = browser();
        expect((await put(b, project())).status).toBe(401);
        expect((await read(b.request('/x'), at({ id: 'one' }))).status).toBe(401);
        expect(await online(b)).toBeUndefined();
        await signIn(b);
        expect((await put(b, project(), { origin: 'https://evil.example' })).status).toBe(403);
        expect((await put(b, project(), { origin: null })).status).toBe(403);
        expect((await deleteMe(b.request('/x', { method: 'DELETE', origin: 'https://evil.example' }))).status).toBe(403);
        expect(await person(b)).not.toBeNull();
    });
    it('what another computer changed is never written over without a word', async () => {
        const b = browser();
        await signIn(b);
        await put(b, project('one', 1000, { 'a.js': 'first' }));
        expect((await put(b, project('one', 2000, { 'a.js': 'new' }), { seen: [1000] })).status).toBe(200);
        // This one still holds the first version, whatever its clock says.
        const late = await put(b, project('one', 3000, { 'a.js': 'late' }), { seen: [1000] });
        expect([late.status, ((await late.json()) as { newer?: boolean }).newer]).toEqual([409, true]);
        // An answer that never arrived is asked for again.
        expect((await put(b, project('one', 2000, { 'a.js': 'new' }))).status).toBe(200);
        expect(((await (await read(b.request('/x'), at({ id: 'one' }))).json()) as { project: { files: object } }).project.files).toEqual({ 'a.js': 'new' });
    });
    it('files with secrets stay on the computer', async () => {
        const b = browser();
        await signIn(b);
        await put(b, project('one', 1, { '.env': 'KEY=1', 'server/.env.local': 'KEY=1', '.env.example': 'KEY=', 'env.js': 'x' }));
        const { project: online } = (await (await read(b.request('/x'), at({ id: 'one' }))).json()) as { project: { files: object } };
        expect(Object.keys(online.files).sort()).toEqual(['.env.example', 'env.js']);
        expect(['.env', 'a/.ENV', '.env.production'].every(staysHere)).toBe(true);
        expect(Object.keys(forOnline(project('x', 1, { '.env': 'a', b: 'c' }) as never).files)).toEqual(['b']);
    });
    it('there is a most, in size and in number, and it is said in plain words', async () => {
        const b = browser();
        await signIn(b);
        const big = await put(b, project('big', 1, { 'a.txt': 'x'.repeat(MOST_CHARS) }));
        expect(big.status).toBe(413);
        for (let i = 0; i < MOST_PROJECTS; i++) expect((await put(b, project(`p${i}`))).status).toBe(200);
        const full = await put(b, project('more'));
        expect(full.status).toBe(409);
        expect(((await full.json()) as { error: string }).error).toContain(`${MOST_PROJECTS} projects`);
        expect((await put(b, project('p0', 5000), { seen: [1000] })).status).toBe(200);
    });
    it('takes only what is a project', async () => {
        const good = project();
        expect(readSent(good)).toEqual(good);
        for (const bad of [null, 'x', [], { ...good, id: '../a' }, { ...good, id: 5 }, { ...good, at: 'now' }, { ...good, files: [] }, { ...good, files: { a: 1 } }, { ...good, turns: [{ role: 'system', content: 'x' }] }, { ...good, turns: 'x' }]) expect(readSent(bad)).toBeUndefined();
        expect(readSent({ ...good, at: Date.now() + 1e9, extra: 'x' })).not.toHaveProperty('extra');
        expect(readSent({ ...good, at: Date.now() + 1e9 })!.at).toBeLessThan(Date.now() + 120_000);
        const b = browser();
        await signIn(b);
        expect((await put(b, 'not json')).status).toBe(400);
    });
});

describe('work here and work online', () => {
    const here = (id: string, when: number, known?: number) => ({ ...project(id, when), turns: [], ...(known === undefined ? {} : { online: known }) }) as never as Parameters<typeof besideIt>[0];
    it('is one list, the last one worked on first', () => {
        const list = shelfOf([here('a', 10), here('b', 20, 20)], [{ id: 'b', name: 'B, renamed there', at: 30 }, { id: 'c', name: 'C', at: 5 }]);
        expect(list).toEqual([
            { id: 'b', name: 'B, renamed there', at: 30, where: 'both' },
            { id: 'a', name: 'Project a', at: 10, where: 'here' },
            { id: 'c', name: 'C', at: 5, where: 'online' },
        ]);
    });
    it('opens the later one, and knows when both were changed', () => {
        const there = (when: number) => ({ id: 'a', name: 'A', at: when });
        expect(whichToOpen(here('a', 10), undefined)).toBe('here');
        expect(whichToOpen(undefined, there(10))).toBe('online');
        expect(whichToOpen(here('a', 10), there(10))).toBe('here');
        expect(whichToOpen(here('a', 20, 10), there(10))).toBe('here');
        expect(whichToOpen(here('a', 10, 10), there(20))).toBe('online');
        expect(whichToOpen(here('a', 30, 10), there(20))).toBe('both');
        expect(whichToOpen(here('a', 30), there(20))).toBe('both');
    });
    it('keeps the files that never left, and gives the other version a name of its own', () => {
        const mine = { ...here('a', 10), files: { 'a.js': 'mine', '.env': 'KEY=1' } };
        expect(broughtHere(here('a', 20), mine)).toMatchObject({ at: 20, online: 20, files: { 'index.html': '<h1>Hi</h1>', '.env': 'KEY=1' } });
        const beside = besideIt({ ...mine, online: 5 });
        expect(beside.id).not.toBe('a');
        expect(beside.online).toBeUndefined();
        expect(beside.name).toBe('Project a (from this browser)');
        expect(forOnline({ ...mine, online: 5 })).not.toHaveProperty('online');
    });
});

describe('leaving', () => {
    it('logs out here, and everywhere', async () => {
        const home = browser();
        const phone = browser();
        await signIn(home);
        await signIn(phone);
        home.keep(await out(home.request('/x', { method: 'POST' })));
        expect(await person(home)).toBeNull();
        expect(await person(phone)).not.toBeNull();
        await signIn(home);
        phone.keep(await out(phone.request('/x', { method: 'POST', body: '{"everywhere":true}' })));
        expect(await person(home)).toBeNull();
    });
    it('deletes the account with everything in it', async () => {
        const b = browser();
        await signIn(b);
        await put(b, project());
        const cookie = b.jar.get('fac_account')!;
        expect((await deleteMe(b.request('/x', { method: 'DELETE' }))).status).toBe(200);
        b.jar.set('fac_account', cookie);
        expect(await person(b)).toBeNull();
        await signIn(b);
        expect(await online(b)).toEqual([]);
    });
    it('keeps someone who comes back signed in, and lets go after 60 days away', async () => {
        const b = browser();
        await signIn(b);
        const first = b.jar.get('fac_account');
        const days = (n: number) => vi.useFakeTimers({ now: Date.now() + n * 86_400_000, toFake: ['Date'] });
        days(8);
        b.keep(await me(b.request('/api/account')));
        expect(b.jar.get('fac_account')).not.toBe(first);
        days(59);
        expect(await person(b)).not.toBeNull();
        days(61);
        expect(await person(b)).toBeNull();
    });
    it('reads titles only after a yes', async () => {
        const b = browser();
        await signIn(b);
        expect((await patchMe(b.request('/x', { method: 'PATCH', body: '{"improve":"yes"}' }))).status).toBe(400);
        await patchMe(b.request('/x', { method: 'PATCH', body: '{"improve":true}' }));
        expect((await person(b))!.improve).toBe(true);
    });
    it('is one account for GitHub and Google with the same address', async () => {
        const one = await kept().signIn({ provider: 'github', providerId: '7', email: 'Ann@example.com', name: 'Ann' });
        const two = await kept().signIn({ provider: 'google', providerId: 'g', email: 'ann@example.com', name: 'Ann G' });
        expect(two.id).toBe(one.id);
    });
});
