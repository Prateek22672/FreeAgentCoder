import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { checkApi, notRunning } from './apiContract';

/** A notes API with cookie sessions; `leaky` forgets to filter by the signed-in user, as generated apps often do. */
function notesApi(leaky = false): Promise<{ base: string; close: () => void }> {
    const users = new Map<string, { id: string; email: string }>();
    const sessions = new Map<string, string>();
    const notes = new Map<string, { id: string; owner: string; title: string }>();
    let next = 1;
    const server = http.createServer((req, res) => {
        let raw = '';
        req.on('data', (c) => (raw += c));
        req.on('end', () => {
            const body = raw ? JSON.parse(raw) : {};
            const sid = /sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
            const me = sid ? sessions.get(sid) : undefined;
            const send = (status: number, json: unknown, cookie?: string) => {
                res.writeHead(status, { 'content-type': 'application/json', ...(cookie ? { 'set-cookie': cookie } : {}) });
                res.end(JSON.stringify(json));
            };
            const url = req.url ?? '';
            if (url === '/api/health') {return send(200, { ok: true });}
            if (url === '/api/auth/me') {return me ? send(200, { user: users.get(me) }) : send(401, { error: 'Not signed in' });}
            if (url === '/api/auth/signup' && req.method === 'POST') {
                if (!body.email || !body.password) {return send(400, { error: 'email and password' });}
                const id = `u${next++}`;
                users.set(id, { id, email: body.email });
                const s = `s${next++}`;
                sessions.set(s, id);
                return send(201, { user: users.get(id) }, `sid=${s}; HttpOnly; SameSite=Lax; Path=/`);
            }
            if (url === '/api/auth/logout' && req.method === 'POST') {
                if (sid) {sessions.delete(sid);}
                return send(200, { ok: true }, 'sid=; Max-Age=0; Path=/');
            }
            if (!me) {return send(401, { error: 'Not signed in' });}
            const mine = (n: { owner: string }) => leaky || n.owner === me;
            // One record a person (a budget), and a list that needs its month: both right, neither a list without asking.
            if (url === '/api/budget' && req.method === 'GET') {return send(200, { data: { limit: 0 } });}
            if (url === '/api/spending' && req.method === 'GET') {return send(400, { error: 'Give the month: ?month=2026-11' });}
            if (url === '/api/notes' && req.method === 'POST') {
                const note = { id: `n${next++}`, owner: me, title: body.title };
                notes.set(note.id, note);
                return send(201, { data: note });
            }
            if (url === '/api/notes' && req.method === 'GET') {return send(200, { data: [...notes.values()].filter(mine) });}
            const one = /^\/api\/notes\/(\w+)$/.exec(url)?.[1];
            const note = one ? notes.get(one) : undefined;
            if (!note || !mine(note)) {return send(404, { error: 'Not found' });}
            if (req.method === 'GET') {return send(200, { data: note });}
            if (req.method === 'PATCH') {return send(200, { data: Object.assign(note, body) });}
            if (req.method === 'DELETE') {
                notes.delete(note.id);
                return send(200, { ok: true });
            }
            return send(405, { error: 'Method' });
        });
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() })));
}

let close: (() => void) | undefined;
afterEach(() => close?.());

describe('check_api: the API used as the app uses it', () => {
    it('passes an API that signs up, keeps each user to their own notes and signs out', async () => {
        const api = await notesApi();
        close = api.close;
        const { lines, failed } = await checkApi(api.base, [{ path: '/api/notes', create: { title: 'Check' }, update: { title: 'Changed' } }]);
        expect(lines.filter((l) => l.startsWith('✕'))).toEqual([]);
        expect(failed).toBe(0);
        expect(lines.join('\n')).toMatch(/sign up A: POST \/api\/auth\/signup → 201 \(cookie session\)/);
        expect(lines.join('\n')).toMatch(/B cannot read it/);
        expect(lines.join('\n')).toMatch(/signed out, GET \/api\/auth\/me → 401/);
    });

    it("catches an API that shows one user's notes to another, and says why", async () => {
        const api = await notesApi(true);
        close = api.close;
        const { lines, failed } = await checkApi(api.base, [{ path: '/api/notes', create: { title: 'Check' } }]);
        // B could also delete A's note, so A's own delete then fails too: four problems, three of them B's.
        expect(failed).toBe(4);
        expect(lines.filter((l) => l.startsWith('✕')).join('\n')).toMatch(/B does not see it[\s\S]*filter every query by the signed-in user[\s\S]*B cannot read it[\s\S]*B cannot delete it/);
    });

    it('reads each other route without judging its shape: one record, or one that needs parameters, is right', async () => {
        const api = await notesApi();
        close = api.close;
        const { lines, failed } = await checkApi(api.base, [], undefined, Date.now(), ['/api/notes', '/api/budget', '/api/spending']);
        expect(failed).toBe(0);
        expect(lines).toContain('✓ signed in, GET /api/notes → 200 (a list)');
        expect(lines).toContain('✓ signed in, GET /api/budget → 200 (one record)');
        expect(lines).toContain('– GET /api/spending → 400: it needs parameters, so it was not read');
    });

    it('says plainly when the server is not running', async () => {
        const { lines, failed } = await checkApi('http://127.0.0.1:1', []);
        expect(failed).toBe(1);
        expect(lines[0]).toMatch(/the server is not answering at this address/);
    });

    it("tells the agent a port of diagnose's was closed by diagnose, so it starts the app instead of reading a broken API", () => {
        // Release check 11: check_api on 4101 after diagnose had finished read as "1 failed".
        expect(notRunning('http://localhost:4101')).toMatch(/port 4101 was diagnose's own server, closed when diagnose finished\. Start the app/);
        expect(notRunning('http://localhost:4000')).toMatch(/the server is not running there\. Start it/);
    });
});
