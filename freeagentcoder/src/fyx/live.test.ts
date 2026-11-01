import { describe, expect, it } from 'vitest';
import type { ToWebview } from '../shared/protocol';
import { readCommand, signCommand, type InboxCommand } from './inbox';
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
