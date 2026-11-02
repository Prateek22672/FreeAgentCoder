import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Habit } from '../welcome/suggest';
import { barEntries } from './bar';
import { keysConsent, linkKey, pendingFor, readAsk, readShareKeys, readSharedKeys, sameFolder, takeShot, todaySnapshot, writeSharedKeys, writeToday } from './desktop';

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 9, 31, 9);
const habit = (prompt: string, hoursAgo: number, workspace: string, extra: Partial<Habit> = {}): Habit => ({ kind: 'build', prompt, at: NOW - hoursAgo * HOUR, outcome: 'completed', workspace, ...extra });

let dir = '';
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe('what Fyx on the desktop reads', () => {
    it('lists the newest tasks first, and each project once, most recent first', () => {
        const snapshot = todaySnapshot([habit('add dark mode', 30, '/w/packlight'), habit('fix the login', 2, '/w/shop', { chatId: 'c1', outcome: 'budget' }), habit('zip it', 1, '/w/packlight', { kind: 'fyx:zip' })], NOW);
        expect(snapshot.tasks.map((t) => t.prompt)).toEqual(['zip it', 'fix the login', 'add dark mode']);
        expect(snapshot.tasks[1]).toMatchObject({ project: 'shop', folder: '/w/shop', outcome: 'budget', chatId: 'c1' });
        expect(snapshot.projects.map((p) => p.name)).toEqual(['packlight', 'shop']);
        expect(snapshot).toMatchObject({ version: 1, updatedAt: NOW });
    });

    it('is written only once the companion app has made its secret, not just the folder', async () => {
        dir = mkdtempSync(path.join(tmpdir(), 'fac-fyx-'));
        const companion = path.join(dir, '.freeagentcoder');
        expect(await writeToday([habit('add dark mode', 1, '/w/packlight')], NOW, companion)).toBe(false);
        // The release check uses this folder too.
        mkdirSync(companion);
        expect(await writeToday([habit('add dark mode', 1, '/w/packlight')], NOW, companion)).toBe(false);
        writeFileSync(path.join(companion, 'link.key'), 'k'.repeat(64));
        expect(await writeToday([habit('add dark mode', 1, '/w/packlight')], NOW, companion)).toBe(true);
        expect(JSON.parse(readFileSync(path.join(companion, 'today.json'), 'utf8')).tasks[0].prompt).toBe('add dark mode');
    });
});

describe('a request from Fyx on the desktop', () => {
    const key = 'k'.repeat(40);
    it('is read from its own link only, and never empty', () => {
        expect(readAsk('/ask', 'q=run%20packlight')).toEqual({ ok: true, text: 'run packlight', trusted: false });
        expect(readAsk('/ask', 'q=')).toMatchObject({ ok: false });
        expect(readAsk('/task', 'p=abc')).toBeUndefined();
    });

    it("is sent by itself only with the companion's secret, which a web page cannot know", () => {
        expect(readAsk('/ask', `q=run%20it&folder=%2Fw%2Fpacklight&k=${key}`, key)).toEqual({ ok: true, text: 'run it', folder: '/w/packlight', trusted: true });
        expect(readAsk('/ask', 'q=run%20it&k=guess', key)).toMatchObject({ trusted: false });
        expect(readAsk('/ask', `q=run%20it&k=${key}`, undefined)).toMatchObject({ trusted: false });
    });

    it('waits for the window of its own folder, for two minutes', () => {
        const pending = { text: 'Run it', folder: path.resolve('/w/packlight'), trusted: true, at: NOW };
        expect(pendingFor(pending, path.resolve('/w/packlight/'), NOW + 5_000)).toBe(pending);
        expect(pendingFor(pending, path.resolve('/w/shop'), NOW + 5_000)).toBeUndefined();
        expect(pendingFor(pending, path.resolve('/w/packlight'), NOW + 3 * 60 * 1000)).toBeUndefined();
        expect(sameFolder('C:\\Work\\App', 'c:/work/app')).toBe(process.platform === 'win32');
    });

    it('reads the secret only when it is long enough to be one', async () => {
        dir = mkdtempSync(path.join(tmpdir(), 'fac-fyx-'));
        expect(await linkKey(dir)).toBeUndefined();
        writeFileSync(path.join(dir, 'link.key'), 'short');
        expect(await linkKey(dir)).toBeUndefined();
        writeFileSync(path.join(dir, 'link.key'), `${key}\n`);
        expect(await linkKey(dir)).toBe(key);
    });
});

describe('the Fyx bar', () => {
    it('puts what is typed first, then recent requests, then suggestions, each once', () => {
        const entries = barEntries('zip this project', ['Run it', 'zip this project', 'add a footer']);
        expect(entries[0]).toMatchObject({ label: 'zip this project', description: 'Send to Fyx' });
        expect(entries.filter((e) => e.text.toLowerCase() === 'zip this project')).toHaveLength(1);
        expect(entries.filter((e) => e.text === 'Run it')).toHaveLength(1);
        expect(entries.find((e) => e.text === 'add a footer')).toMatchObject({ icon: 'history' });
        expect(barEntries('', [])[0]).toMatchObject({ label: 'Run this project', icon: 'zap' });
    });
});

describe('keys shared with Fyx', () => {
    const secret = 'a'.repeat(64);
    it("are asked for only with the companion's secret", () => {
        expect(readShareKeys('/share-keys', `k=${secret}`, secret)).toBe(true);
        expect(readShareKeys('/share-keys', 'k=nope', secret)).toBe(false);
        expect(readShareKeys('/ask', 'q=x', secret)).toBeUndefined();
    });

    it('are written encrypted, and open only with that secret', async () => {
        dir = mkdtempSync(path.join(tmpdir(), 'fac-fyx-'));
        const keys = [{ provider: 'groq', label: 'Groq 1', last4: 'ab12', secret: 'gsk_live_secret_value' }];
        await writeSharedKeys(keys, secret, NOW, dir);
        const raw = readFileSync(path.join(dir, 'keys.enc'), 'utf8');
        expect(raw).not.toContain('gsk_live_secret_value');
        expect(await readSharedKeys(secret, dir)).toEqual(keys);
        expect(await readSharedKeys('b'.repeat(64), dir)).toBeUndefined();
    });
});

describe('a screen grab from Fyx', () => {
    const key = 'k'.repeat(40);
    it('is attached only from a link with the secret, and only by a plain name', () => {
        expect(readAsk('/ask', `q=fix%20this&shot=ab12cd34ef&k=${key}`, key)).toMatchObject({ shot: 'ab12cd34ef', trusted: true });
        expect(readAsk('/ask', 'q=fix%20this&shot=ab12cd34ef&k=nope', key)).not.toHaveProperty('shot');
        expect(readAsk('/ask', `q=fix%20this&shot=..%2F..%2Fsecret&k=${key}`, key)).not.toHaveProperty('shot');
    });

    it('becomes an image attachment with its preview, read once and then removed', async () => {
        dir = mkdtempSync(path.join(tmpdir(), 'fac-fyx-'));
        mkdirSync(path.join(dir, 'shots'));
        writeFileSync(path.join(dir, 'shots', 'ab12cd34ef.png'), Buffer.from([137, 80, 78, 71]));
        writeFileSync(path.join(dir, 'shots', 'ab12cd34ef.thumb'), 'data:image/jpeg;base64,AAAA');
        expect(await takeShot('ab12cd34ef', dir)).toEqual({ name: 'screen.png', kind: 'image', mimeType: 'image/png', size: 4, data: 'iVBORw==', thumb: 'data:image/jpeg;base64,AAAA' });
        expect(await takeShot('ab12cd34ef', dir)).toBeUndefined();
        expect(await takeShot('../secret', dir)).toBeUndefined();
    });
});

describe('letting Fyx use the keys', () => {
    it('is agreed with one Fyx: a new install has a new secret and is asked again', () => {
        expect(keysConsent('a'.repeat(64))).toBe(keysConsent('a'.repeat(64)));
        expect(keysConsent('a'.repeat(64))).not.toBe(keysConsent('b'.repeat(64)));
        expect(keysConsent('a'.repeat(64))).not.toContain('aaaa');
    });
});
