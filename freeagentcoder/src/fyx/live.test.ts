import { describe, expect, it } from 'vitest';
import type { ToWebview } from '../shared/protocol';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ANY_WINDOW, isMine, readCommand, signCommand, watchInbox, type InboxCommand } from './inbox';
import { idleStatus, localAddress, nextStatus } from './live';

const start = { type: 'turnStart', turnId: 't1', prompt: 'add a dark mode toggle\nto the settings page', tier: 'balanced', tierReason: '', pinned: false, playbooks: [], at: 1000 } as unknown as ToWebview;
const end = (over: Record<string, unknown>) => ({ type: 'turnEnd', turnId: 't1', reason: 'completed', steps: 9, durationMs: 200_000, tokens: 1, files: [{ path: 'a' }, { path: 'b' }], canUndo: true, ...over }) as unknown as ToWebview;

describe("the agent's live status, for Fyx on the desktop", () => {
    it('follows a task from start to done: its first line, steps, what it does now', () => {
        let s = nextStatus(idleStatus('w', false, 0), start, 1000, 'brightsmile-dental');
        expect(s).toMatchObject({ state: 'working', task: 'add a dark mode toggle to the settings page', project: 'brightsmile-dental', startedAt: 1000, steps: 0 });
        s = nextStatus(s, { type: 'toolStart', turnId: 't1', callId: 'c', tool: 'edit_file', label: 'Editing src/App.tsx' }, 2000);
        s = nextStatus(s, { type: 'toolEnd', turnId: 't1', callId: 'c', tool: 'edit_file', ok: true } as unknown as ToWebview, 3000);
        expect(s).toMatchObject({ doing: 'Editing src/App.tsx', steps: 1 });
        s = nextStatus(s, end({ preview: { kind: 'url', target: 'http://localhost:5173/', auto: true } }), 4000);
        expect(s).toMatchObject({ state: 'done', endedAt: 4000, files: 2, preview: 'http://localhost:5173/' });
        expect(s.doing).toBeUndefined();
    });

    it('waits for an OK, and goes back to work once it is given', () => {
        let s = nextStatus(idleStatus('w', false, 0), start, 1000);
        s = nextStatus(s, { type: 'approval', turnId: 't1', approval: { id: 'ap-1', label: 'Run npm install', dangerous: false } } as unknown as ToWebview, 2000);
        expect(s).toMatchObject({ state: 'waiting', approval: { id: 'ap-1', label: 'Run npm install', dangerous: false } });
        s = nextStatus(s, { type: 'approvalResolved', turnId: 't1', id: 'ap-1' } as unknown as ToWebview, 3000);
        expect(s.state).toBe('working');
        expect(s.approval).toBeUndefined();
    });

    it('says how a task ended, and an instant answer is no task to follow', () => {
        const running = nextStatus(idleStatus('w', false, 0), start, 1000);
        expect(nextStatus(running, end({ reason: 'aborted' }), 2).state).toBe('stopped');
        expect(nextStatus(running, end({ reason: 'error' }), 2).state).toBe('failed');
        expect(nextStatus(running, end({ reason: 'budget' }), 2).state).toBe('paused');
        expect(nextStatus(running, end({ idle: true }), 2).state).toBe('paused');
        expect(nextStatus(running, end({ quiet: true }), 2)).toMatchObject({ state: 'idle', task: undefined });
    });

    it('remembers what was just done and what the agent said, an instant answer too', () => {
        let s = nextStatus(idleStatus('w', false, 0), { ...start, prompt: 'hi' } as ToWebview, 1000);
        s = nextStatus(s, { type: 'assistant', turnId: 't1', content: 'Hi! **What** should we work on in `pack2`?' }, 1100);
        s = nextStatus(s, end({ quiet: true, files: [] }), 1200);
        expect(s).toMatchObject({ state: 'idle', task: undefined, recent: [{ task: 'hi', state: 'answered', reply: 'Hi! What should we work on in pack2?', at: 1200 }] });

        s = nextStatus(s, start, 2000);
        s = nextStatus(s, { type: 'text', turnId: 't1', delta: 'Added the ' }, 2100);
        s = nextStatus(s, { type: 'text', turnId: 't1', delta: 'dark mode toggle.' }, 2200);
        expect(s.reply).toBe('Added the dark mode toggle.');
        s = nextStatus(s, end({}), 2300);
        expect(s.recent?.[0]).toMatchObject({ task: 'add a dark mode toggle to the settings page', state: 'done', reply: 'Added the dark mode toggle.', files: 2 });
        expect(s.recent?.[1]).toMatchObject({ task: 'hi' });
    });

    it('passes on the next steps the panel offers, only those Fyx can take, and drops them once anything else starts', () => {
        const next = [
            { id: 'preview', label: 'Open the preview', because: 'Running at localhost:5173', category: 'check', action: 'preview', preview: { kind: 'url', target: 'http://localhost:5173/', auto: true } },
            { id: 'commit', label: 'Commit these changes', because: '2 changed files not committed yet', category: 'ship', prompt: 'Commit my changes with a clear message' },
            { id: 'test', label: 'Run the checks', because: '2 files changed and no check ran after', category: 'check', action: 'test', prompt: 'Test my project and explain any failures.' },
        ];
        let s = nextStatus(nextStatus(idleStatus('w', false, 0), start, 1000), end({ next }), 2000);
        expect(s.v).toBe(1);
        expect(s.next).toEqual([
            { id: 'preview', label: 'Open the preview', because: 'Running at localhost:5173', open: 'http://localhost:5173/' },
            { id: 'commit', label: 'Commit these changes', because: '2 changed files not committed yet', send: 'Commit my changes with a clear message' },
            { id: 'test', label: 'Run the checks', because: '2 files changed and no check ran after', send: 'Test my project and explain any failures.' },
        ]);
        // A page on disk opens only in VS Code; nothing to take leaves no list at all.
        const file = [{ id: 'preview', label: 'Open the page', because: 'index.html is ready to open', category: 'check', action: 'preview', preview: { kind: 'file', target: 'site/index.html', auto: true } }];
        expect(nextStatus(nextStatus(idleStatus('w', false, 0), start, 1000), end({ next: file }), 2000).next).toBeUndefined();
        // A new task: what was offered after the last one is done with.
        s = nextStatus(s, start, 3000);
        expect(s.next).toBeUndefined();
        // An older extension sends none: the file is as it was.
        expect(nextStatus(nextStatus(idleStatus('w', false, 0), start, 1000), end({}), 2000).next).toBeUndefined();
    });

    it('only a local address is passed on to open in the browser', () => {
        expect(localAddress('http://localhost:5173/')).toBe('http://localhost:5173/');
        expect(localAddress('http://127.0.0.1:3000/app')).toBe('http://127.0.0.1:3000/app');
        expect(localAddress('https://evil.example/')).toBeUndefined();
        expect(localAddress('src/index.html')).toBeUndefined();
    });
});

describe('answers from Fyx on the desktop', () => {
    const secret = 'a'.repeat(64);
    const window = '11111111-2222-4333-8444-555555555555';
    const command: InboxCommand = { action: 'allow', window, id: 'ap-1', text: '', at: 1793500000000, nonce: 'abcdef0123456789' };
    const now = command.at + 5000;

    it('signs the same way Fyx does (desktop/fyx/test/inbox.test.js checks this example too)', () => {
        expect(signCommand(command, secret)).toBe('4e776923cd9958fd87bc5efe55bd438c61417ec598f97fdde53e7caf0efacf26');
    });

    it('takes a signed, fresh command for this window, once', () => {
        const seen = new Set<string>();
        const raw = { ...command, sig: signCommand(command, secret) };
        expect(readCommand(raw, secret, window, now, seen)).toEqual(command);
        expect(readCommand(raw, secret, window, now, seen)).toBeUndefined();
    });

    it('refuses one that is forged, changed, stale, or for another window', () => {
        const sig = signCommand(command, secret);
        expect(readCommand({ ...command, sig }, 'b'.repeat(64), window, now, new Set())).toBeUndefined();
        expect(readCommand({ ...command, action: 'deny', sig }, secret, window, now, new Set())).toBeUndefined();
        expect(readCommand({ ...command, sig }, secret, window, command.at + 3 * 60_000, new Set())).toBeUndefined();
        expect(readCommand({ ...command, sig }, secret, 'another-window-0000', now, new Set())).toBeUndefined();
        expect(readCommand({ ...command, action: 'rm -rf', sig }, secret, window, now, new Set())).toBeUndefined();
    });
});

describe('work from Fyx with no link for VS Code to ask about', () => {
    const secret = 'a'.repeat(64);
    const window = '11111111-2222-4333-8444-555555555555';
    const signed = (over: Partial<InboxCommand>): InboxCommand & { sig: string } => {
        const c: InboxCommand = { action: 'queue', window: ANY_WINDOW, id: '', text: 'hi', at: Date.now(), nonce: Math.random().toString(16).slice(2).padEnd(16, '0'), ...over };
        return { ...c, sig: signCommand(c, secret) };
    };

    it('the folder is part of what is signed, and a command without one signs as before', () => {
        const c: InboxCommand = { action: 'queue', window: ANY_WINDOW, id: '', text: 'x', at: 1793500000000, nonce: 'abcdef0123456789', folder: 'C:\\Work\\bakery' };
        expect(signCommand(c, secret)).not.toBe(signCommand({ ...c, folder: 'C:\\Work\\other' }, secret));
        expect(signCommand({ ...c, folder: undefined }, secret)).not.toBe(signCommand(c, secret));
    });

    it('an "any" command is for the window with that project, or any window if none is named', () => {
        expect(isMine(undefined, undefined)).toBe(true);
        expect(isMine('C:\\Work\\bakery', 'c:\\work\\bakery')).toBe(true);
        expect(isMine('C:\\Work\\bakery', 'C:\\Work\\other')).toBe(false);
        expect(isMine('C:\\Work\\bakery', undefined)).toBe(false);
    });

    function inbox() {
        const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-inbox-'));
        fs.writeFileSync(path.join(home, 'link.key'), secret);
        const dir = path.join(home, 'inbox');
        fs.mkdirSync(dir);
        return dir;
    }
    const waitFor = async (check: () => boolean) => {
        for (let i = 0; i < 60 && !check(); i++) {
            await new Promise((r) => setTimeout(r, 50));
        }
    };

    it('two windows watching: one takes it, once, and the file is gone', async () => {
        const dir = inbox();
        const got: string[] = [];
        const one = watchInbox(window, (c) => got.push(`one:${c.text}`), dir);
        const two = watchInbox('22222222-2222-4333-8444-555555555555', (c) => got.push(`two:${c.text}`), dir);
        const c = signed({ text: 'build a page' });
        fs.writeFileSync(path.join(dir, `${ANY_WINDOW}.${c.nonce}.json`), JSON.stringify(c));
        await waitFor(() => got.length > 0);
        await new Promise((r) => setTimeout(r, 200));
        one.dispose();
        two.dispose();
        expect(got.length).toBe(1);
        expect(got[0]).toMatch(/build a page/);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('a command for another project is left for that project\'s window', async () => {
        const dir = inbox();
        const got: string[] = [];
        const other = watchInbox(window, (c) => got.push(c.text), dir, () => 'C:\\Work\\other');
        const c = signed({ text: 'for the bakery', folder: 'C:\\Work\\bakery' });
        fs.writeFileSync(path.join(dir, `${ANY_WINDOW}.${c.nonce}.json`), JSON.stringify(c));
        await new Promise((r) => setTimeout(r, 400));
        expect(got).toEqual([]);
        expect(fs.readdirSync(dir).length).toBe(1);
        other.dispose();
        const right = watchInbox('33333333-2222-4333-8444-555555555555', (c2) => got.push(c2.text), dir, () => 'c:\\work\\bakery');
        await waitFor(() => got.length > 0);
        right.dispose();
        expect(got).toEqual(['for the bakery']);
    });

    it('a forged command is thrown away, not obeyed', async () => {
        const dir = inbox();
        const got: string[] = [];
        const w = watchInbox(window, (c) => got.push(c.text), dir);
        const c = { ...signed({ text: 'run this' }), sig: '00'.repeat(32) };
        fs.writeFileSync(path.join(dir, `${ANY_WINDOW}.${c.nonce}.json`), JSON.stringify(c));
        await waitFor(() => fs.readdirSync(dir).length === 0);
        w.dispose();
        expect(got).toEqual([]);
    });
});
