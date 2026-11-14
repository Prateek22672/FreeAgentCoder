import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PageReport } from '../preview/checkPage';
import { checkAccount, googleButtonScript, googleSignInState, googleVerdict, hasSignIn, signedInProblem, signInScript, signUp } from './signInCheck';

const report = (scriptResult: object | undefined, errors: string[] = []): PageReport => ({
    errors,
    warnings: [],
    title: 'Finance Tracker',
    text: '',
    elements: 3,
    layout: [],
    phoneLayout: [],
    quality: [],
    scriptResult: scriptResult ? JSON.stringify(scriptResult) : undefined,
});

describe('what the signed-in page shows', () => {
    it('reports the error a real blank dashboard had, a blank page, and a form that never lets you in', () => {
        expect(signedInProblem(report({ stage: 'signed-in', path: '/', chars: 0, text: '' }, ['Uncaught TypeError: transactions.filter is not a function (src/pages/Dashboard.tsx:577)']))).toBe(
            'after signing in, at /, the browser reports Uncaught TypeError: transactions.filter is not a function (src/pages/Dashboard.tsx:577)',
        );
        expect(signedInProblem(report({ stage: 'signed-in', path: '/dashboard', chars: 0, text: '' }))).toBe('after signing in, the page at /dashboard is blank: it shows nothing at all');
        expect(signedInProblem(report({ stage: 'still-on-form', path: '/login', chars: 60, text: 'Sign in Email Password Invalid credentials' }))).toContain('did not get past it: the page still asks for the password and says "Sign in Email Password Invalid credentials"');
    });

    it('lets a working signed-in page through, and an app with no form to use', () => {
        expect(signedInProblem(report({ stage: 'signed-in', path: '/', chars: 469, text: 'Finance Tracker Dashboard Transactions Budgets' }))).toBeUndefined();
        expect(signedInProblem(report({ stage: 'no-form', path: '/' }))).toBeUndefined();
        expect(signedInProblem(report(undefined, ['boom']))).toBeUndefined();
    });

    it('signs in with the test account it was given', () => {
        const script = signInScript({ email: 'a@example.com', password: 'p"w' });
        expect(script).toContain('set(email, "a@example.com");');
        expect(script).toContain('set(password, "p\\"w");');
    });
});

describe('knowing an app has sign-in', () => {
    it('finds a password field in the app’s own pages, not in its packages', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-signin-'));
        mkdirSync(path.join(root, 'client', 'src', 'pages'), { recursive: true });
        mkdirSync(path.join(root, 'node_modules', 'ui'), { recursive: true });
        writeFileSync(path.join(root, 'node_modules', 'ui', 'Login.tsx'), '<input type="password" />');
        writeFileSync(path.join(root, 'client', 'src', 'pages', 'Home.tsx'), 'export default () => <h1>Hi</h1>;');
        expect(await hasSignIn(root)).toBe(false);
        writeFileSync(path.join(root, 'client', 'src', 'pages', 'Login.tsx'), '<input type={"password"} value={password} />');
        expect(await hasSignIn(root)).toBe(true);
    });
});

describe('signing up a test account', () => {
    let server: http.Server;
    let base = '';
    beforeAll(async () => {
        server = http.createServer((req, res) => {
            let body = '';
            req.on('data', (chunk: Buffer) => (body += chunk.toString()));
            req.on('end', () => {
                if (req.method === 'POST' && req.url === '/api/auth/signup') {
                    const data = JSON.parse(body) as { name?: string; confirmPassword?: string };
                    // Wants a name and a confirmation, like many sign-up forms.
                    if (!data.name || !data.confirmPassword) {
                        res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"Name and confirmPassword are required"}');
                        return;
                    }
                    res.writeHead(201, { 'content-type': 'application/json' }).end('{"data":{"id":"1"}}');
                    return;
                }
                res.writeHead(404, { 'content-type': 'text/html' }).end(`Cannot ${req.method} ${req.url}`);
            });
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => server.close());

    it('finds the route and the body the API takes', async () => {
        expect(await signUp([base], checkAccount(1))).toEqual({ ok: true, base, route: '/api/auth/signup' });
    });

    it('says nothing for an API it does not know, and what the API said when it refuses every body', async () => {
        const other = http.createServer((_req, res) => res.writeHead(404).end());
        await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
        const otherBase = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
        expect(await signUp([otherBase], checkAccount(2))).toBeUndefined();
        other.close();
        const refusing = http.createServer((_req, res) => res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"PrismaClientInitializationError: no such table: User"}'));
        await new Promise<void>((resolve) => refusing.listen(0, '127.0.0.1', resolve));
        const refusingBase = `http://127.0.0.1:${(refusing.address() as AddressInfo).port}`;
        const result = await signUp([refusingBase], checkAccount(3));
        refusing.close();
        expect(result).toMatchObject({ ok: false });
        expect(result && !result.ok && result.detail).toContain('no such table: User');
    });
});

describe('Google sign-in: implemented, configured, or neither', () => {
    it('reads the starter’s route and the server’s .env', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-google-'));
        expect(await googleSignInState(root)).toBeUndefined();
        mkdirSync(path.join(root, 'server', 'src', 'routes'), { recursive: true });
        writeFileSync(path.join(root, 'server', 'src', 'routes', 'auth.ts'), "auth.post('/google', tries, validateBody(googleBody), async (req, res) => {});");
        writeFileSync(path.join(root, 'server', '.env'), 'PORT=4000\nGOOGLE_CLIENT_ID=\n');
        expect(await googleSignInState(root)).toBe('implemented');
        writeFileSync(path.join(root, 'server', '.env'), 'PORT=4000\nGOOGLE_CLIENT_ID=123-abc.apps.googleusercontent.com\n');
        expect(await googleSignInState(root)).toBe('configured');
    });
});

describe('Google sign-in, proven as far as a check can go without a real Google account', () => {
    const ORIGIN = 'http://localhost:5173';
    it("is fine when Google's button loads and nothing refuses the address", () => {
        const verdict = googleVerdict(report({ stage: 'button', path: '/login' }), ORIGIN);
        expect(verdict.ok).toBe(true);
        expect(verdict.line).toMatch(/Google's button loads .* only a real Google account can finish/);
    });

    it('says exactly what to add in Google Cloud Console when Google refuses the address', () => {
        const refused = report({ stage: 'button', path: '/login' }, ['console error: [GSI_LOGGER]: The given origin is not allowed for the given client ID.']);
        const verdict = googleVerdict(refused, ORIGIN);
        expect(verdict.ok).toBe(false);
        expect(verdict.line).toContain('add http://localhost:5173 under Authorized JavaScript origins');
    });

    it('tells a page that never drew the button from Google not loading at all', () => {
        expect(googleVerdict(report({ stage: 'no-button', path: '/login' }), ORIGIN).line).toMatch(/no client id from GET \/api\/auth\/providers/);
        expect(googleVerdict(report({ stage: 'no-script', path: '/login' }), ORIGIN).line).toMatch(/did not load .* could not be checked/);
    });

    it('is a script that finds the sign-in page and waits for the button', () => {
        const script = googleButtonScript();
        expect(script).toContain('accounts.google.com/gsi/button');
        expect(script).toContain("input[type=password]");
        // Runs as an async function body.
        expect(() => new Function(`return (async () => {\n${script}\n})`)).not.toThrow();
    });
});