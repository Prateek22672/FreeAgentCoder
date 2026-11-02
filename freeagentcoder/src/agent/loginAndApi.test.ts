import * as http from 'node:http';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { answers, apiTargets, proxyTargetsIn } from './apiTargets';
import { loginIn } from './signInCheck';
import { asksForLogin, settleUnderstanding, tierFor, type Understanding } from './understand';
import { gradeTask } from './difficulty';

const understood = (over: Partial<Understanding>): Understanding => ({
    options: [],
    request: '',
    kind: 'change',
    newTopic: false,
    complaint: false,
    previousProblem: '',
    deliverable: '',
    mustNot: [],
    inputs: [],
    question: '',
    confidence: 0.9,
    ...over,
});

describe('asking for sign-in details is a quick look-up, not a build', () => {
    it('knows the request, typos and all', () => {
        for (const ask of ['give login credientials', 'what is the admin password?', 'login details pls', 'share the demo account', 'test user credentials?', 'i need the login creds']) {
            expect(asksForLogin(ask), ask).toBe(true);
        }
        for (const build of ['add a login page', 'create an admin account', 'fix the login', 'reset the password flow', 'hash the passwords', 'build sign in with google']) {
            expect(asksForLogin(build), build).toBe(false);
        }
    });

    it('the interpreter called it documents; it is a quick task now, graded quick on a fast model', () => {
        const settled = settleUnderstanding('give login credientials', understood({ kind: 'documents', request: 'Provide login credentials for the locally running website.', deliverable: 'Admin username and password' }));
        expect(settled.kind).toBe('chore');
        expect(tierFor(settled.kind)).toBe('fast');
        expect(gradeTask({ tier: tierFor(settled.kind), kind: settled.kind, prompt: 'give login credientials' }).grade).toBe('quick');
    });

    it('documents only when a document is named', () => {
        expect(settleUnderstanding('where is the config read?', understood({ kind: 'documents', request: 'Explain where the config is read' })).kind).toBe('explain');
        expect(settleUnderstanding('move the footer links up', understood({ kind: 'documents', request: 'Move the footer links' })).kind).toBe('change');
        expect(settleUnderstanding('make a pdf of the menu', understood({ kind: 'documents', request: 'Make a PDF of the menu' })).kind).toBe('documents');
    });
});

describe('the sign-in details a reply gives', () => {
    it('reads them however they are written', () => {
        expect(loginIn('Login Credentials:\n\nEmail: demo@example.com\nPassword: Demo-pass-123\n\nYou can log in at http://localhost:5173')).toEqual({ email: 'demo@example.com', password: 'Demo-pass-123' });
        expect(loginIn('- **Email:** `admin@shop.dev`\n- **Password:** `S3cret!pass`')).toEqual({ email: 'admin@shop.dev', password: 'S3cret!pass' });
        expect(loginIn('The password is hunter22.')).toBeUndefined();
        expect(loginIn('No account exists yet. Want me to create one?')).toBeUndefined();
    });

    it("knows CROCS's placeholder is no password", () => {
        expect(loginIn('Email: demo@example.com\nPassword: [secret hidden by CROCS]')?.password).toBe('[secret hidden by CROCS]');
    });
});

describe('the API behind a site', () => {
    it("reads a dev proxy's local targets, as strings or as objects", () => {
        expect(proxyTargetsIn(`server: {\n  proxy: { '/api': 'http://localhost:4000' },\n},`)).toEqual(['http://localhost:4000']);
        expect(proxyTargetsIn(`proxy: {\n '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },\n '/socket': { target: "http://localhost:8001", ws: true },\n}`)).toEqual(['http://127.0.0.1:8000', 'http://localhost:8001']);
        expect(proxyTargetsIn(`proxy: { '/api': 'https://api.example.com' }`)).toEqual([]);
        expect(proxyTargetsIn('export default defineConfig({ plugins: [react()] })')).toEqual([]);
    });

    it('finds them in a client folder, and in package.json', async () => {
        const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fac-api-'));
        await fs.mkdir(path.join(root, 'client'));
        await fs.writeFile(path.join(root, 'client', 'vite.config.ts'), `export default defineConfig({ server: { proxy: { '/api': 'http://localhost:4000' } } });`);
        await fs.mkdir(path.join(root, 'web'));
        await fs.writeFile(path.join(root, 'web', 'package.json'), JSON.stringify({ proxy: 'http://localhost:5000/' }));
        expect((await apiTargets(root)).sort()).toEqual(['http://localhost:4000', 'http://localhost:5000']);
        await fs.rm(root, { recursive: true, force: true });
    });

    it('a server that answers anything is up; nothing listening is not', async () => {
        const server = http.createServer((_req, res) => res.writeHead(404).end()).listen(0);
        await new Promise((r) => server.once('listening', r));
        const port = (server.address() as { port: number }).port;
        expect(await answers(`http://127.0.0.1:${port}`)).toBe(true);
        server.close();
        await new Promise((r) => server.once('close', r));
        expect(await answers(`http://127.0.0.1:${port}`, 1000)).toBe(false);
    });
});
