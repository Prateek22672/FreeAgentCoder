import 'server-only';
import { createHash } from 'node:crypto';
import type { Vouched } from './people';
import type { Keys, ProviderId } from './setup';

/**
 * Signing in with GitHub or Google: the page to send someone to, and what to make of the code they come back with. Only
 * their name and a proven address are asked for. The tokens are used once, here, and never kept.
 *
 * GitHub: docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
 * Google: developers.google.com/identity/openid-connect/openid-connect
 */

/** What this sign-in was started with, kept in a cookie until they are back. */
export interface Started {
    provider: ProviderId;
    /** Comes back in the address: a sign-in nobody here started is refused. */
    state: string;
    /** Proves to them that whoever brings the code is who asked for it. */
    verifier: string;
    /** Comes back inside Google's answer, so an old answer cannot be used again. */
    nonce: string;
    back: string;
    /** When, in seconds. */
    at: number;
}

/** They have no address they have proved is theirs, so there is nothing to know them by. */
export class NoProvenAddress extends Error {}

const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export function signInAddress(keys: Keys, started: Started, callback: string): string {
    const google = started.provider === 'google';
    const to = new URL(google ? 'https://accounts.google.com/o/oauth2/v2/auth' : 'https://github.com/login/oauth/authorize');
    const ask: Record<string, string> = {
        client_id: keys.id,
        redirect_uri: callback,
        scope: google ? 'openid email profile' : 'read:user user:email',
        state: started.state,
        code_challenge: challenge(started.verifier),
        code_challenge_method: 'S256',
        prompt: 'select_account',
        ...(google ? { response_type: 'code', nonce: started.nonce } : {}),
    };
    for (const [name, value] of Object.entries(ask)) to.searchParams.set(name, value);
    return to.toString();
}

type Fetch = typeof fetch;

async function read<T>(response: Response, what: string): Promise<T> {
    if (!response.ok) throw new Error(`sign-in: ${what} HTTP ${response.status}`);
    return (await response.json()) as T;
}

async function exchange(url: string, keys: Keys, code: string, verifier: string, callback: string, get: Fetch): Promise<Record<string, unknown>> {
    const response = await get(url, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: keys.id, client_secret: keys.secret, code, code_verifier: verifier, redirect_uri: callback, grant_type: 'authorization_code' }).toString(),
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
    });
    const said = await read<Record<string, unknown>>(response, 'token');
    // GitHub answers 200 to a code it does not accept, with the reason inside.
    if (typeof said.error === 'string') throw new Error(`sign-in: token ${said.error.slice(0, 60)}`);
    return said;
}

async function fromGithub(keys: Keys, code: string, started: Started, callback: string, get: Fetch): Promise<Vouched> {
    const said = await exchange('https://github.com/login/oauth/access_token', keys, code, started.verifier, callback, get);
    if (typeof said.access_token !== 'string') throw new Error('sign-in: no token');
    const init = { headers: { authorization: `Bearer ${said.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'fyxable' }, cache: 'no-store' as const, signal: AbortSignal.timeout(10_000) };
    const [user, addresses] = await Promise.all([
        get('https://api.github.com/user', init).then((r) => read<{ id?: number; login?: string; name?: string | null }>(r, 'user')),
        get('https://api.github.com/user/emails', init).then((r) => read<{ email: string; primary: boolean; verified: boolean }[]>(r, 'addresses')),
    ]);
    if (typeof user.id !== 'number') throw new Error('sign-in: no user');
    const proven = addresses.filter((a) => a.verified);
    const email = (proven.find((a) => a.primary) ?? proven[0])?.email;
    if (!email) throw new NoProvenAddress();
    return { provider: 'github', providerId: String(user.id), email, name: user.name?.trim() || user.login || email.split('@')[0]! };
}

async function fromGoogle(keys: Keys, code: string, started: Started, callback: string, get: Fetch): Promise<Vouched> {
    const said = await exchange('https://oauth2.googleapis.com/token', keys, code, started.verifier, callback, get);
    const body = typeof said.id_token === 'string' ? said.id_token.split('.')[1] : undefined;
    if (!body) throw new Error('sign-in: no id token');
    // It came straight from Google over HTTPS, so its signature adds nothing (their own guide says so). What it says is checked.
    const who = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    const issuer = who.iss === 'https://accounts.google.com' || who.iss === 'accounts.google.com';
    if (!issuer || who.aud !== keys.id || who.nonce !== started.nonce || !(Number(who.exp) > Date.now() / 1000) || typeof who.sub !== 'string') throw new Error('sign-in: the answer is not for us');
    const email = typeof who.email === 'string' && (who.email_verified === true || who.email_verified === 'true') ? who.email : undefined;
    if (!email) throw new NoProvenAddress();
    return { provider: 'google', providerId: who.sub, email, name: (typeof who.name === 'string' && who.name.trim()) || email.split('@')[0]! };
}

export const whoCameBack = (keys: Keys, code: string, started: Started, callback: string, get: Fetch = fetch): Promise<Vouched> =>
    (started.provider === 'google' ? fromGoogle : fromGithub)(keys, code, started, callback, get);
