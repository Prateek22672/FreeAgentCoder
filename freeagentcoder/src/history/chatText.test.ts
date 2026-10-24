import { mkdirSync, mkdtempSync, utimesSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { removeCookieJars } from '../agent/cookieJars';
import type { ToWebview } from '../shared/protocol';
import { chatText, chatTurns } from './chatText';

const chat = [
    { type: 'turnStart', turnId: 't1', prompt: 'Run the website locally', tier: 'fast', at: 0 },
    { type: 'toolEnd', turnId: 't1', callId: 'c1', tool: 'run_command', label: '$ npm run dev  (background)', ok: true, summary: 'running as p1' },
    { type: 'text', turnId: 't1', delta: 'Started dev in ' },
    { type: 'text', turnId: 't1', delta: 'the background.' },
    { type: 'turnEnd', turnId: 't1', reason: 'completed', steps: 2, durationMs: 8_000, tokens: 0, files: [] },
    { type: 'turnStart', turnId: 't2', prompt: 'after signing in the dashobrad is blank why', tier: 'deep', at: 0 },
    { type: 'notice', turnId: 't2', level: 'warn', message: 'gemini:gemini-3.8-flash (Agentic CLI) failed (rate limit); switching to gemini:gemini-3.7-flash (Agentic CLI).' },
    { type: 'toolEnd', turnId: 't2', callId: 'c2', tool: 'fetch_url', label: 'Fetch http://localhost:4000/api/auth/login', ok: false, error: 'returned HTTP 404 Not Found.' },
    { type: 'assistant', turnId: 't2', content: 'The API returns { data: [...] } and the page called .filter on it.' },
    { type: 'notice', turnId: 't2', level: 'warn', message: 'Paused after 1M tokens to check with you.' },
    { type: 'turnEnd', turnId: 't2', reason: 'budget', steps: 55, durationMs: 729_000, tokens: 1_011_673, files: [{ path: 'client/src/pages/Dashboard.tsx' }] },
] as unknown as ToWebview[];

describe('a chat as text', () => {
    it('has every request, reply and step, and how each task ended, without the routing chatter', () => {
        const text = chatText(chat, 'Run the website locally');
        expect(chatTurns(chat)).toBe(2);
        expect(text).toContain('# Run the website locally');
        expect(text).toContain('## 1. You');
        expect(text).toContain('- ✓ $ npm run dev  (background) (running as p1)');
        expect(text).toContain('Started dev in the background.');
        expect(text).toContain('[done · 8 s · 0 tokens · 2 steps]');
        expect(text).toContain('## 2. You');
        expect(text).toContain('after signing in the dashobrad is blank why');
        expect(text).toContain('- ✕ Fetch http://localhost:4000/api/auth/login\n    returned HTTP 404 Not Found.');
        expect(text).toContain('The API returns { data: [...] } and the page called .filter on it.');
        expect(text).toContain('> Paused after 1M tokens to check with you.');
        expect(text).toContain('[paused for Continue · 12 min · 1.01M tokens · 55 steps · changed client/src/pages/Dashboard.tsx]');
        expect(text).not.toContain('switching to');
    });
});

describe('curl cookie jars left by checks', () => {
    it('removes the ones curl wrote during the task, and nothing else', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'fac-jars-'));
        mkdirSync(path.join(root, 'server'));
        mkdirSync(path.join(root, 'node_modules'));
        const jar = '# Netscape HTTP Cookie File\n# https://curl.se/docs/http-cookies.html\n#HttpOnly_localhost\tFALSE\t/\tFALSE\t0\ttoken\teyJhbGciOi\n';
        writeFileSync(path.join(root, 'cookies.txt'), jar);
        writeFileSync(path.join(root, 'cookies4.txt'), jar);
        writeFileSync(path.join(root, 'server', 'cookies.txt'), jar);
        writeFileSync(path.join(root, 'node_modules', 'cookies.txt'), jar);
        writeFileSync(path.join(root, 'notes.txt'), 'my own notes');
        writeFileSync(path.join(root, 'old-cookies.txt'), jar);
        const before = Date.now() - 60_000;
        utimesSync(path.join(root, 'old-cookies.txt'), new Date(before - 60_000), new Date(before - 60_000));
        expect((await removeCookieJars(root, before)).sort()).toEqual(['cookies.txt', 'cookies4.txt', 'server/cookies.txt']);
        expect(existsSync(path.join(root, 'notes.txt'))).toBe(true);
        expect(existsSync(path.join(root, 'old-cookies.txt'))).toBe(true);
        expect(existsSync(path.join(root, 'node_modules', 'cookies.txt'))).toBe(true);
    });
});
