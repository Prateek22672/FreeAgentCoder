import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserPipe } from '../../preview/browserPipe';
import { findBrowser } from '../../preview/checkPage';

/**
 * The buttons of asking first and of exporting, pressed in a real browser on the panel as it ships (dist/webview.js,
 * built by esbuild), through the browser's own mouse. Skipped when it has not been built or there is no browser.
 */
const DIST = path.resolve(__dirname, '../../../dist');
const built = existsSync(path.join(DIST, 'webview.js'));

describe.skipIf(!built)('the panel, pressed', () => {
    let browser: BrowserPipe | undefined;
    let folder = '';
    let send: <T = Record<string, unknown>>(method: string, params?: Record<string, unknown>) => Promise<T>;

    const evaluate = async <T>(expression: string): Promise<T> => {
        const out = await send<{ result?: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (out.exceptionDetails) {
            throw new Error(JSON.stringify(out.exceptionDetails).slice(0, 400));
        }
        return out.result?.value as T;
    };
    const pressButton = async (label: string) => {
        const aim = await evaluate<{ x: number; y: number } | null>(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        expect(aim, `${label} is on the page`).not.toBeNull();
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: aim!.x, y: aim!.y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: aim!.x, y: aim!.y, button: 'left', clickCount: 1 });
        await new Promise((resolve) => setTimeout(resolve, 150));
    };
    const press = async (selector: string) => {
        const aim = await evaluate<{ x: number; y: number } | null>(`(() => { const b = document.querySelector(${JSON.stringify(selector)}); if (!b) return null; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        expect(aim, `${selector} is on the page`).not.toBeNull();
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: aim!.x, y: aim!.y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: aim!.x, y: aim!.y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: aim!.x, y: aim!.y, button: 'left', clickCount: 1 });
        await new Promise((resolve) => setTimeout(resolve, 150));
    };
    const post = (message: unknown) => evaluate(`window.postMessage(${JSON.stringify(message)}, '*'); new Promise((r) => setTimeout(r, 120))`);
    const sent = () => evaluate<{ type: string; text?: string }[]>('window.__sent');

    beforeAll(async () => {
        const path_ = await findBrowser();
        if (!path_) {
            return;
        }
        folder = mkdtempSync(path.join(tmpdir(), 'panel-'));
        copyFileSync(path.join(DIST, 'webview.js'), path.join(folder, 'webview.js'));
        copyFileSync(path.join(DIST, 'webview.css'), path.join(folder, 'webview.css'));
        writeFileSync(
            path.join(folder, 'index.html'),
            `<!doctype html><link rel="stylesheet" href="webview.css"><div id="app"></div><script>window.__sent = []; window.acquireVsCodeApi = () => ({ postMessage: (m) => window.__sent.push(m), getState: () => undefined, setState: () => {} });</script><script src="webview.js"></script>`,
        );
        browser = await BrowserPipe.open(path_, { width: 900, height: 800 });
        const { targetId } = await browser.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await browser.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
        send = (method, params = {}) => browser!.send(method, params, sessionId);
        await send('Page.enable');
        await send('Runtime.enable');
        await send('Page.navigate', { url: pathToFileURL(path.join(folder, 'index.html')).href });
        await new Promise((resolve) => setTimeout(resolve, 900));
    }, 30_000);

    afterAll(() => {
        browser?.close();
        if (folder) {
            rmSync(folder, { recursive: true, force: true });
        }
    });

    it('sends the choice pressed, in full, and only once', async () => {
        if (!browser) {
            return;
        }
        const turnId = 'turn-ask';
        await post({ type: 'turnStart', turnId, prompt: 'improve and run it', tier: 'fast', tierReason: '', pinned: false, playbooks: [], at: 1, quiet: true });
        await post({ type: 'assistant', turnId, content: 'This folder has 2 projects. Which one do you mean?' });
        await post({ type: 'choices', turnId, choices: [{ label: 'new2', detail: 'new2', prompt: 'improve and run it (in new2)' }, { label: 'Both', prompt: 'improve and run it (both: new2, shop)' }] });
        await post({ type: 'turnEnd', turnId, reason: 'completed', steps: 0, durationMs: 1, tokens: 0, files: [], canUndo: false, quiet: true });
        expect(await evaluate<string[]>(`[...document.querySelectorAll('.choices .btn')].map((b) => b.textContent)`)).toEqual(['new2', 'Both']);

        await press('.choices .btn');
        const asked = (await sent()).filter((m) => m.type === 'send');
        expect(asked).toEqual([{ type: 'send', text: 'improve and run it (in new2)' }]);

        // The row stays to show what was picked, and a second press does nothing.
        expect(await evaluate<boolean>(`document.querySelector('.choices .btn').classList.contains('picked')`)).toBe(true);
        await press('.choices .btn:nth-child(2)');
        expect((await sent()).filter((m) => m.type === 'send')).toHaveLength(1);
    }, 30_000);

    it('"grill me": the usual answers are picked, one can be changed, and Build sends them all once', async () => {
        if (!browser) {
            return;
        }
        const turnId = 'turn-grill';
        const questions = [
            { id: 'how', question: 'Who uses it, and where is its data kept?', choices: ['Just for me, saved in this browser', 'Many people, each with an account'], pick: 0 },
            { id: 'look', question: 'How should it look?', choices: ['You pick a look that suits it', 'Dark'], pick: 0 },
        ];
        await post({ type: 'turnStart', turnId, prompt: 'make me a habit tracker app', tier: 'fast', tierReason: '', pinned: false, playbooks: [], at: 2, quiet: true });
        await post({ type: 'assistant', turnId, content: 'A few quick choices before I build.' });
        await post({ type: 'grill', turnId, prompt: 'make me a habit tracker app', intro: '', questions });
        await post({ type: 'turnEnd', turnId, reason: 'completed', steps: 0, durationMs: 1, tokens: 0, files: [], canUndo: false, quiet: true });
        expect(await evaluate<string[]>(`[...document.querySelectorAll('.grill-opt.on')].map((b) => b.textContent)`)).toEqual(['Just for me, saved in this browser', 'You pick a look that suits it']);

        const before = (await sent()).filter((m) => m.type === 'send').length;
        await press('.grill-q:nth-child(2) .grill-opt:nth-child(2)');
        await press('.grill-actions .btn');
        const asked = (await sent()).filter((m) => m.type === 'send').slice(before);
        expect(asked).toEqual([
            { type: 'send', text: 'make me a habit tracker app\n\nMy answers:\n- Who uses it, and where is its data kept? Just for me, saved in this browser\n- How should it look? Dark' },
        ]);
        await press('.grill-actions .btn:nth-child(2)');
        expect((await sent()).filter((m) => m.type === 'send').slice(before)).toHaveLength(1);
        // A long answer shows its name, and what it means beneath; the agent still gets it whole.
        await post({ type: 'turnStart', turnId: 'turn-scope', prompt: 'make a habit tracker', tier: 'fast', tierReason: '', pinned: false, playbooks: [], at: 3, quiet: true });
        await post({
            type: 'grill',
            turnId: 'turn-scope',
            prompt: 'make a habit tracker',
            intro: '',
            questions: [{ id: 'scope', question: 'What should I build?', choices: ['Just the product: the app itself, in this browser', 'The complete full-stack app: a landing page, sign-in and a database'], pick: 0 }],
        });
        await post({ type: 'turnEnd', turnId: 'turn-scope', reason: 'completed', steps: 0, durationMs: 1, tokens: 0, files: [], canUndo: false, quiet: true });
        await evaluate(`[...document.querySelectorAll('.grill')].at(-1).id = 'scope-card'`);
        const scope = '#scope-card';
        expect(await evaluate<string[]>(`[...document.querySelectorAll('${scope} .grill-opt')].map((b) => b.textContent)`)).toEqual(['Just the product', 'The complete full-stack app']);
        expect(await evaluate<string>(`document.querySelector('${scope} .grill-means').textContent`)).toBe('the app itself, in this browser');
        await press(`${scope} .grill-opt:nth-child(2)`);
        expect(await evaluate<string>(`document.querySelector('${scope} .grill-means').textContent`)).toBe('a landing page, sign-in and a database');
        const sentBefore = (await sent()).filter((m) => m.type === 'send').length;
        await press(`${scope} .grill-actions .btn`);
        expect((await sent()).filter((m) => m.type === 'send').slice(sentBefore)).toEqual([
            { type: 'send', text: 'make a habit tracker\n\nMy answers:\n- What should I build? The complete full-stack app: a landing page, sign-in and a database' },
        ]);
    }, 30_000);

    it('folds a long code block in a reply, opens it on press, and copies all of it (14 Nov)', async () => {
        if (!browser) {
            return;
        }
        const code = Array.from({ length: 40 }, (_, i) => `const line${i} = ${i};`).join('\n');
        await post({ type: 'turnStart', turnId: 'turn-fold', prompt: 'show me', tier: 'fast', tierReason: '', pinned: false, playbooks: [], at: 4, quiet: true });
        await post({ type: 'assistant', turnId: 'turn-fold', content: `Here it is:\n\n\`\`\`ts\n${code}\n\`\`\`\n\nAnd a short one:\n\n\`\`\`ts\nconst a = 1;\n\`\`\`` });
        await post({ type: 'turnEnd', turnId: 'turn-fold', reason: 'completed', steps: 0, durationMs: 1, tokens: 0, files: [], canUndo: false, quiet: true });
        await evaluate(`[...document.querySelectorAll('.code-block')].slice(-2).forEach((b, i) => (b.id = 'fold-' + i))`);
        expect(await evaluate<boolean>(`document.querySelector('#fold-0').classList.contains('folded')`)).toBe(true);
        expect(await evaluate<boolean>(`document.querySelector('#fold-1').classList.contains('folded')`)).toBe(false);
        expect(await evaluate<string>(`document.querySelector('#fold-0 .code-more').textContent`)).toBe('Show all 40 lines');
        const height = () => evaluate<number>(`document.querySelector('#fold-0 pre').getBoundingClientRect().height`);
        const folded = await height();
        await press('#fold-0 .code-more');
        expect(await height()).toBeGreaterThan(folded * 2);
        expect(await evaluate<string>(`document.querySelector('#fold-0 .code-more').textContent`)).toBe('Show less');
        await press('#fold-0 .code-copy');
        const copied = (await sent()).filter((m) => m.type === 'copy').at(-1) as { text?: string } | undefined;
        expect(copied?.text?.split('\n')).toHaveLength(40);
    }, 30_000);

    it('back-to-back thoughts are one row; a thought after a visible step keeps its own (15 Nov)', async () => {
        if (!browser) {
            return;
        }
        const turnId = 'turn-think';
        await post({ type: 'turnStart', turnId, prompt: 'build it', tier: 'deep', tierReason: '', pinned: false, playbooks: [], at: 5, quiet: true });
        // Three thoughts with only plan updates between them (nothing shown): one row.
        for (const [n, call] of [
            [1, 'p1'],
            [2, 'p2'],
            [3, 'p3'],
        ] as const) {
            await post({ type: 'reasoning', turnId, delta: `thought ${n}` });
            await post({ type: 'toolStart', turnId, callId: call, tool: 'todo_write', label: 'Update plan', args: {} });
        }
        // A file read shows a row: the thought after it is its own.
        await post({ type: 'toolStart', turnId, callId: 'r1', tool: 'read_file', label: 'Read src/App.tsx', args: { path: 'src/App.tsx' } });
        await post({ type: 'reasoning', turnId, delta: 'thought 4' });
        await post({ type: 'turnEnd', turnId, reason: 'completed', steps: 4, durationMs: 1, tokens: 0, files: [], canUndo: false, quiet: true });
        const rows = await evaluate<string[]>(`[...document.querySelectorAll('.thinking')].slice(-2).map((d) => d.querySelector('.thinking-text').textContent)`);
        expect(rows[0]).toBe('thought 1\n\nthought 2\n\nthought 3');
        expect(rows[1]).toBe('thought 4');
    }, 30_000);

    it('Settings shows its pages in named groups, the essentials first and the rest under More', async () => {
        if (!browser) {
            return;
        }
        const tabs = () => evaluate<string[]>(`[...document.querySelectorAll('.settings-nav button')].map((b) => b.getAttribute('aria-label'))`);
        const groups = () => evaluate<string[]>(`[...document.querySelectorAll('.settings-nav .nav-group-text')].map((g) => g.textContent)`);
        await post({ type: 'showSettings' });
        expect(await groups()).toEqual(['Essentials', 'Behaviour', 'More']);
        expect(await tabs()).toEqual(['Overview', 'API Keys', 'Model', 'Permissions', 'Agent', 'Quality', 'Desktop', 'More sections']);
        await press('.settings-nav .nav-more');
        expect((await tabs()).slice(8)).toEqual(['History', 'MCP servers', 'Plans', 'Usage', 'Health', 'Learning', 'Logs']);
        await press('.settings-nav .nav-more');
        expect(await tabs()).toHaveLength(8);
        // A section under More opened from elsewhere shows with the rest of More.
        await post({ type: 'showSettings', section: 'logs' });
        expect(await tabs()).toContain('Logs');
        await press('.settings-back');
    }, 30_000);

    it('the first-run checklist: Show me puts the request in the box, the test step runs, and Hide sends it away', async () => {
        if (!browser) {
            return;
        }
        await post({ type: 'reset' });
        const firstRun = [
            { id: 'ask', title: 'Ask about this project', why: 'It reads the code first.', done: true, prompt: 'Explain this project.' },
            { id: 'build', title: 'Change something, with proof', why: 'Every change is checked.', done: false, prompt: 'Find one small, useful fix in this project, make it, and prove it works.' },
            { id: 'test', title: 'Test your project', why: 'Runs your checks.', done: false },
        ];
        // Settings the test leaves out read as empty, at any depth (as scripts/gallery/make.mjs does), so the home screen draws.
        await evaluate(`(() => {
            const forgiving = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : forgiving(), apply: () => forgiving() });
            const deep = (o) => Array.isArray(o) ? o : new Proxy(o, { get: (t, k) => (k in t ? (t[k] && typeof t[k] === 'object' ? deep(t[k]) : t[k]) : typeof k === 'symbol' ? undefined : forgiving()) });
            window.dispatchEvent(new MessageEvent('message', { data: { type: 'settings', settings: deep(${JSON.stringify({ usableKeys: 1, keys: [], providers: [], firstRun })}) } }));
            return new Promise((r) => setTimeout(r, 150));
        })()`);
        // The Settings panel itself may not draw from the stand-in; the server list's refresh redraws the home screen.
        await post({ type: 'servers', servers: [] });
        expect(await evaluate<string>(`document.querySelector('.first-run .first-count')?.textContent`)).toBe('1 of 3');
        // A done step has no Show me.
        expect(await evaluate<number>(`document.querySelectorAll('.first-run .first-step.done .btn').length`)).toBe(0);
        await press('.first-run .first-step:nth-child(2) .btn');
        expect(await evaluate<string>(`document.querySelector('textarea').value`)).toBe('Find one small, useful fix in this project, make it, and prove it works.');
        const before = (await sent()).length;
        await press('.first-run .first-step:nth-child(3) .btn');
        expect((await sent()).slice(before).map((m) => m.type)).toContain('testProject');
        await press('.first-run .card-head button');
        expect((await sent()).map((m) => m.type)).toContain('dismissFirstRun');
        expect(await evaluate<number>(`document.querySelectorAll('.first-run').length`)).toBe(0);
        await evaluate(`document.querySelector('textarea').value = ''`);
    }, 30_000);

    it('someone who comes back sees their last three chats before the suggestions', async () => {
        if (!browser) {
            return;
        }
        await post({ type: 'reset' });
        const now = Date.now();
        const recent = ['Fees desk for my classes', 'Fix the login page', 'Make it live', 'An older chat'].map((title, i) => ({ id: `c${i}`, title, updatedAt: now - (i + 1) * 3_600_000 }));
        const items = ['Run the project', 'Find and fix a bug', 'Test the project', 'Explain this project', 'Write a README'].map((title) => ({ id: title, icon: 'play', label: title, line: 'In this folder', why: title, prompt: title }));
        await evaluate(`(() => {
            const forgiving = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : forgiving(), apply: () => forgiving() });
            const deep = (o) => Array.isArray(o) ? o : new Proxy(o, { get: (t, k) => (k in t ? (t[k] && typeof t[k] === 'object' ? deep(t[k]) : t[k]) : typeof k === 'symbol' ? undefined : forgiving()) });
            const settings = ${JSON.stringify({ usableKeys: 1, keys: [], providers: [], firstRun: [], welcome: { heading: 'What next?', items, recent } })};
            settings.welcome.project = undefined;
            window.dispatchEvent(new MessageEvent('message', { data: { type: 'settings', settings: deep(settings) } }));
            return new Promise((r) => setTimeout(r, 150));
        })()`);
        await post({ type: 'servers', servers: [] });
        expect(await evaluate<string[]>(`[...document.querySelectorAll('.recent-title')].map((e) => e.textContent)`)).toEqual(['Fees desk for my classes', 'Fix the login page', 'Make it live']);
        const place = await evaluate<{ chats: number; idea: number }>(`(() => {
            const idea = [...document.querySelectorAll('.welcome button')].find((b) => b.textContent.includes('Run the project'));
            return { chats: document.querySelector('.recent-chats').getBoundingClientRect().bottom, idea: idea.getBoundingClientRect().top };
        })()`);
        expect(place.chats).toBeLessThanOrEqual(place.idea);
        if (process.env.FAC_HOME_SHOT) {
            const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
            writeFileSync(process.env.FAC_HOME_SHOT, Buffer.from(shot.data, 'base64'));
        }
    }, 30_000);

    it('exports the chat from Chat history, and not from the header', async () => {
        if (!browser) {
            return;
        }
        expect(await evaluate<number>(`document.querySelectorAll('.header-actions button[title^="Export"]').length`)).toBe(0);
        await press('.header-actions button[title="Chat history"]');
        await post({ type: 'history', mode: 'on', chats: [], currentId: 'chat' });
        await pressButton('Export this chat');
        expect((await sent()).some((m) => m.type === 'exportChat')).toBe(true);
    }, 30_000);
});
