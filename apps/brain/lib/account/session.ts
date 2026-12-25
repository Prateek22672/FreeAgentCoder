import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { accounts, type Person } from './people';
import { cookieDomain, sessionSecret } from './setup';

/**
 * Who is signed in, in one cookie the page's scripts cannot read: the person's id, a number that changes when they sign
 * out everywhere, and when it was made, signed so that it cannot be changed. Nothing personal is in it.
 */

const COOKIE = 'fac_account';
const DAY = 24 * 60 * 60;
const LASTS = 60 * DAY;
/** An older one is made anew on the next visit, so someone who keeps coming stays signed in. */
const RENEW = 7 * DAY;

/** What a cookie is for goes into its signature: one made for a sign-in under way can never pass for a session. */
type Purpose = 'session' | 'signing-in';

const sign = (purpose: Purpose, body: string, secret: string) => createHmac('sha256', secret).update(`${purpose}.${body}`).digest('base64url');

export function seal(purpose: Purpose, value: object, secret: string): string {
    const body = Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${body}.${sign(purpose, body, secret)}`;
}

export function unseal<T>(purpose: Purpose, sealed: string | undefined, secret: string): T | undefined {
    const [body, mark, ...rest] = (sealed ?? '').split('.');
    if (!body || !mark || rest.length) return undefined;
    const right = Buffer.from(sign(purpose, body, secret));
    const given = Buffer.from(mark);
    if (right.length !== given.length || !timingSafeEqual(right, given)) return undefined;
    try {
        return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    } catch {
        return undefined;
    }
}

export const random = () => randomBytes(32).toString('base64url');
export const nowSeconds = () => Math.floor(Date.now() / 1000);

export function readCookie(request: Request, name: string): string | undefined {
    for (const part of (request.headers.get('cookie') ?? '').split(';')) {
        const at = part.indexOf('=');
        if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
    }
    return undefined;
}

export function writeCookie(response: NextResponse, request: Request, name: string, value: string, seconds: number, path = '/'): void {
    response.cookies.set(name, value, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path,
        maxAge: seconds,
        domain: cookieDomain(request),
    });
}

interface Session {
    p: string;
    v: number;
    t: number;
}

export function startSession(response: NextResponse, request: Request, person: Person): void {
    const secret = sessionSecret();
    if (secret) writeCookie(response, request, COOKIE, seal('session', { p: person.id, v: person.version, t: nowSeconds() } satisfies Session, secret), LASTS);
}

export const endSession = (response: NextResponse, request: Request) => writeCookie(response, request, COOKIE, '', 0);

/** The person this request comes from. `renew` when their cookie should be made anew. */
export async function whoIs(request: Request): Promise<{ person: Person; renew: boolean } | undefined> {
    const secret = sessionSecret();
    const store = accounts();
    const session = secret && store ? unseal<Session>('session', readCookie(request, COOKIE), secret) : undefined;
    if (!session || !store) return undefined;
    const age = nowSeconds() - session.t;
    if (typeof session.p !== 'string' || !(age >= -60 && age < LASTS)) return undefined;
    const person = await store.person(session.p);
    // Deleted, or signed out everywhere since.
    if (!person || person.version !== session.v) return undefined;
    return { person, renew: age > RENEW };
}
