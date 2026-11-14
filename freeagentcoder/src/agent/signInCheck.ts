import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { PageReport } from '../preview/checkPage';

/**
 * Using an app with sign-in as a person would, before the task may end. A
 * finance tracker was handed over with sign-in broken and, once that was fixed,
 * a blank white dashboard: its page called .filter on the API's { data: [...] }
 * and React drew nothing. Build, type check and a signed-out page check all
 * passed; the fix then took seven turns and 4.8M tokens. Signing up a test
 * account and signing in through the app's own form shows that error at once.
 */

export const SIGN_UP_ROUTES = ['/api/auth/register', '/api/auth/signup', '/api/auth/sign-up', '/api/users/register', '/api/users/signup', '/api/register', '/api/signup'];
export const SIGN_IN_ROUTES = ['/api/auth/login', '/api/auth/signin', '/api/auth/sign-in', '/api/users/login', '/api/users/signin', '/api/login', '/api/signin'];

export interface Account {
    email: string;
    password: string;
    name: string;
}

export function checkAccount(now = Date.now()): Account {
    return { email: `freeagentcoder-check-${now.toString(36)}@example.com`, password: 'Check-pass-2026!', name: 'FreeAgentCoder Check' };
}

export type SignUp = { ok: true; base: string; route: string } | { ok: false; detail: string };

const isJson = (response: Response) => /json/i.test(response.headers.get('content-type') ?? '');

/**
 * Signs `account` up through the API at the first of `bases` that has a sign-up
 * route. Undefined when none has one (an app whose API this does not know);
 * a route that refuses every body is reported with what it answered.
 */
export async function signUp(bases: string[], account: Account, signal?: AbortSignal): Promise<SignUp | undefined> {
    const tried: string[] = [];
    for (const base of bases) {
        for (const route of SIGN_UP_ROUTES) {
            for (const body of [
                { name: account.name, email: account.email, password: account.password },
                { name: account.name, email: account.email, password: account.password, confirmPassword: account.password },
                { email: account.email, password: account.password },
                { username: 'freeagentcoder-check', email: account.email, password: account.password },
            ]) {
                const response = await fetch(`${base}${route}`, {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(body),
                    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
                }).catch(() => undefined);
                // No such route here: an answer that is not the API's (Vite's own page, a 404) is not a refusal.
                if (!response || response.status === 404 || (!isJson(response) && !response.ok) || (response.ok && !isJson(response))) {
                    break;
                }
                if (response.ok) {
                    return { ok: true, base, route };
                }
                tried.push(`POST ${route} answered ${response.status}: ${(await response.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160)}`);
            }
        }
        if (tried.length) {
            return { ok: false, detail: tried.slice(0, 2).join('; ') };
        }
    }
    return undefined;
}

/** The check_page script that signs in through the app's own form and reports where that led. */
export function signInScript(account: Pick<Account, 'email' | 'password'>): string {
    return [
        'const sleep = (ms) => new Promise((r) => setTimeout(r, ms));',
        "const field = () => document.querySelector('input[type=password]');",
        'for (let i = 0; i < 12 && !field(); i++) {',
        "  const link = [...document.querySelectorAll('a,button')].find((el) => /^\\s*(sign ?in|log ?in|login)\\s*$/i.test(el.textContent || ''));",
        '  if (link && i === 3) link.click();',
        '  await sleep(250);',
        '}',
        'const password = field();',
        "if (!password) return { stage: 'no-form', path: location.pathname };",
        'const form = password.closest("form") || document;',
        "const email = form.querySelector('input[type=email],input[name*=email i],input[autocomplete=email],input[autocomplete=username],input[name*=user i],input[type=text]');",
        "const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };",
        `if (email) set(email, ${JSON.stringify(account.email)});`,
        `set(password, ${JSON.stringify(account.password)});`,
        "const submit = form.querySelector('button[type=submit],input[type=submit]') || [...form.querySelectorAll('button')].find((b) => /sign ?in|log ?in|login|continue/i.test(b.textContent || ''));",
        'if (submit) submit.click(); else if (form.requestSubmit) form.requestSubmit();',
        'await sleep(4000);',
        "const text = (document.body.innerText || '').replace(/\\s+/g, ' ').trim();",
        "return { stage: field() ? 'still-on-form' : 'signed-in', path: location.pathname, chars: text.length, text: text.slice(0, 200) };",
    ].join('\n');
}

/**
 * The check_page script for Google sign-in, once it is configured: on the sign-in page (found as signInScript finds
 * it), wait for Google's own button, which Google draws in a frame from accounts.google.com. Signing in needs a real
 * Google account; this proves everything up to that, and the browser's console says if Google refuses the address.
 */
export function googleButtonScript(): string {
    return [
        'const sleep = (ms) => new Promise((r) => setTimeout(r, ms));',
        "const field = () => document.querySelector('input[type=password]');",
        'for (let i = 0; i < 12 && !field(); i++) {',
        "  const link = [...document.querySelectorAll('a,button')].find((el) => /^\\s*(sign ?in|log ?in|login)\\s*$/i.test(el.textContent || ''));",
        '  if (link && i === 3) link.click();',
        '  await sleep(250);',
        '}',
        'let frame = null;',
        "for (let i = 0; i < 40 && !frame; i++) { frame = document.querySelector('iframe[src*=\"accounts.google.com/gsi/button\"]'); if (!frame) await sleep(250); }",
        'const loaded = !!(window.google && window.google.accounts);',
        "return { stage: frame ? 'button' : loaded ? 'no-button' : 'no-script', path: location.pathname };",
    ].join('\n');
}

/** What the Google check found, in a line for the person: a refusal by Google is theirs to fix in Google Cloud Console. */
export function googleVerdict(report: PageReport, origin: string): { ok: boolean; line: string } {
    let stage: string | undefined;
    try {
        stage = report.scriptResult ? (JSON.parse(report.scriptResult) as { stage?: string }).stage : undefined;
    } catch {
        stage = undefined;
    }
    const refused = report.errors.find((e) => /not allowed for the given client id|origin.*not allowed|idpiframe_initialization_failed|gsi\/button.*\b40[03]\b/i.test(e));
    if (refused) {
        return {
            ok: false,
            line: `Google sign-in: Google refuses this address. In Google Cloud Console, APIs & Services, Credentials, open the OAuth client and add ${origin} under Authorized JavaScript origins (a change can take a few minutes), then reload.`,
        };
    }
    if (stage === 'button') {
        return { ok: true, line: "Google sign-in: Google's button loads on the sign-in page and Google accepts this address; only a real Google account can finish signing in." };
    }
    if (stage === 'no-button') {
        return { ok: false, line: "Google sign-in: Google's script loaded but no button was drawn: the page got no client id from GET /api/auth/providers, or does not show GoogleButton." };
    }
    return { ok: false, line: "Google sign-in: Google's script did not load on the sign-in page (accounts.google.com may be blocked or this computer offline), so it could not be checked." };
}

interface SignInResult {
    stage: 'no-form' | 'still-on-form' | 'signed-in';
    path: string;
    chars?: number;
    text?: string;
}

/** What is wrong once signed in, in a line, or undefined when the signed-in page works (or there was no form to use). */
export function signedInProblem(report: PageReport): string | undefined {
    let result: SignInResult | undefined;
    try {
        result = report.scriptResult ? (JSON.parse(report.scriptResult) as SignInResult) : undefined;
    } catch {
        result = undefined;
    }
    if (!result || result.stage === 'no-form') {
        return undefined;
    }
    if (result.stage === 'still-on-form') {
        return `signing in through the form did not get past it: the page still asks for the password${result.text ? ` and says "${result.text.slice(0, 160)}"` : ''}${report.errors[0] ? `; the browser reports ${report.errors[0]}` : ''}`;
    }
    if (report.errors.length) {
        return `after signing in, at ${result.path}, the browser reports ${report.errors.slice(0, 3).join(' | ')}`;
    }
    if ((result.chars ?? 0) < 20) {
        return `after signing in, the page at ${result.path} is blank: it shows ${result.chars ? `only "${result.text}"` : 'nothing at all'}`;
    }
    return undefined;
}

/**
 * Google sign-in in the full-stack starter, as implemented, configured or not:
 * the code being there is not the same as it working. Undefined when the
 * project has no such route.
 */
export async function googleSignInState(root: string): Promise<'configured' | 'implemented' | undefined> {
    const route = await fs.readFile(path.join(root, 'server', 'src', 'routes', 'auth.ts'), 'utf8').catch(() => '');
    if (!/\.post\(\s*['"]\/google['"]/.test(route)) {
        return undefined;
    }
    const env = await fs.readFile(path.join(root, 'server', '.env'), 'utf8').catch(() => '');
    return /^\s*GOOGLE_CLIENT_ID\s*=\s*\S+/m.test(env) ? 'configured' : 'implemented';
}

const SOURCE = /\.(?:tsx|jsx|vue|svelte|html)$/i;
const SKIP = new Set(['node_modules', 'dist', 'build', '.git', '.next', '.freeagentcoder', 'coverage']);

/** Whether the app has a sign-in form: a password field in its own pages. */
export async function hasSignIn(root: string, limit = 400): Promise<boolean> {
    let seen = 0;
    const walk = async (dir: string, depth: number): Promise<boolean> => {
        if (depth > 6) {
            return false;
        }
        for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
            if (seen >= limit) {
                return false;
            }
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!SKIP.has(entry.name) && !entry.name.startsWith('.') && (await walk(full, depth + 1))) {
                    return true;
                }
            } else if (SOURCE.test(entry.name)) {
                seen++;
                const text = await fs.readFile(full, 'utf8').catch(() => '');
                if (/type\s*=\s*\{?\s*["'`]password["'`]/i.test(text)) {
                    return true;
                }
            }
        }
        return false;
    };
    return walk(root, 0);
}

/**
 * The email and password a reply gives the person ("Email: demo@example.com", "**Password:** `Demo-pass-123`"), to
 * sign in with them before they are handed over; undefined when it gives none.
 */
export function loginIn(reply: string): { email: string; password: string } | undefined {
    const text = reply.replace(/\*\*/g, '');
    const email = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/.exec(text)?.[0];
    const password = /\bpass(?:word)?\s*(?:is|[:=])\s*`?([^\s`]+?)`?(?=[\s.,;)]*(?:\n|$|\s))/im.exec(text)?.[1]?.replace(/[.,;)]+$/, '');
    // CROCS hides secrets in files from the model: what it read in their place is no password.
    const placeholder = /\[secret|hidden by crocs/i.test(text.slice(text.search(/\bpass(?:word)?\b/i)));
    if (!email || (!password && !placeholder)) {
        return undefined;
    }
    return { email, password: placeholder ? '[secret hidden by CROCS]' : password! };
}

/** How far the sign-in script got: no form at all, still on the form, or signed in. */
export function signInStage(report: PageReport): SignInResult['stage'] | undefined {
    try {
        return report.scriptResult ? (JSON.parse(report.scriptResult) as SignInResult).stage : undefined;
    } catch {
        return undefined;
    }
}
