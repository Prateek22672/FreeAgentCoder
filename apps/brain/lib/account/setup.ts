import 'server-only';
import { SITE_URL } from '../site';

/**
 * Accounts on Fyxable: which ways of signing in are switched on, and where. Everything stays hidden until its keys are in
 * the deployment's settings, so this code can be live long before accounts are.
 *
 * Accounts have a database of their own (ACCOUNTS_*), apart from the one with counts and settings (lib/kv.ts): names,
 * addresses and people's projects never sit next to the numbers the admin page reads.
 */

export type ProviderId = 'github' | 'google';
export const PROVIDER_IDS: ProviderId[] = ['github', 'google'];

export interface Keys {
    id: string;
    secret: string;
}

const env = (name: string) => process.env[name]?.trim() || undefined;

/** A pretend sign-in for working on the screens, with everything kept in memory. Never on a deployment. */
export const pretend = () => process.env.NODE_ENV !== 'production' && process.env.ACCOUNTS_PRETEND === '1';

export function keysOf(provider: ProviderId): Keys | undefined {
    const id = env(provider === 'github' ? 'GITHUB_SIGNIN_ID' : 'GOOGLE_SIGNIN_ID');
    const secret = env(provider === 'github' ? 'GITHUB_SIGNIN_SECRET' : 'GOOGLE_SIGNIN_SECRET');
    return id && secret ? { id, secret } : undefined;
}

/** What the cookies are signed with. Short ones are refused: a guessable secret is a way into every account. */
export function sessionSecret(): string | undefined {
    if (pretend()) return 'pretend-secret-for-this-computer-only';
    const secret = env('ACCOUNTS_SECRET');
    return secret && secret.length >= 32 ? secret : undefined;
}

export function database(): { url: string; key: string } | undefined {
    const url = env('ACCOUNTS_SUPABASE_URL')?.replace(/\/$/, '');
    const key = env('ACCOUNTS_SUPABASE_KEY');
    return url && key ? { url, key } : undefined;
}

/** The sign-in buttons to show. None until the database, the secret and that provider's keys are all there. */
export function signInWith(): ProviderId[] {
    if (pretend()) return PROVIDER_IDS;
    if (!sessionSecret() || !database()) return [];
    return PROVIDER_IDS.filter((provider) => keysOf(provider));
}

/** The app on an address of its own. It shows what /fyxable shows (next.config.mjs). */
export const WORK_HOST = 'work.freeagentcoder.com';
const OWN_DOMAIN = 'freeagentcoder.com';

/** Where this site is, for the address GitHub and Google send people back to: it must be the one they were told. */
export const siteOrigin = (request: Request) => (process.env.NODE_ENV === 'production' ? SITE_URL : new URL(request.url).origin);

/** One sign-in for www and work. Undefined on any other host (a computer, a preview): the cookie is that host's alone. */
export function cookieDomain(request: Request): string | undefined {
    const host = new URL(siteOrigin(request)).hostname;
    return host === OWN_DOMAIN || host.endsWith(`.${OWN_DOMAIN}`) ? OWN_DOMAIN : undefined;
}

/** Where to go after signing in: a page of ours, whatever the link said. */
export function safeBack(value: string | null | undefined, request: Request): string {
    const home = siteOrigin(request);
    const fallback = `${home}/fyxable`;
    if (!value || value.length > 500 || /[\\\u0000-\u0020]/.test(value)) return fallback;
    try {
        const to = new URL(value, home);
        const ours = to.origin === home || to.origin === `https://${WORK_HOST}`;
        return ours && !to.pathname.startsWith('/api/') ? to.toString() : fallback;
    } catch {
        return fallback;
    }
}

/**
 * Whether a request that changes something came from our own page. The session cookie already stays home on requests from
 * other sites (SameSite=Lax); this is the second lock.
 */
export function fromOurPage(request: Request): boolean {
    const origin = request.headers.get('origin');
    if (!origin) return false;
    try {
        return new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host);
    } catch {
        return false;
    }
}
