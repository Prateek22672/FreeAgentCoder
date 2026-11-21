import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserPipe } from '../../preview/browserPipe';
import { findBrowser } from '../../preview/checkPage';

/**
 * The plan as a route (the owner, 21 Nov), on the panel as it ships (dist/webview.js) in a real browser: the work goes
 * under the stop at work, done stops fold, and it holds up when the model forgets to mark a step, rewrites the plan, or
 * the task carries on after a pause. FAC_ROUTE_SHOT=<file.png> saves a picture. Skipped when not built or no browser.
 */
const DIST = path.resolve(__dirname, '../../../dist');
const built = existsSync(path.join(DIST, 'webview.js'));

type Todo = { content: string; status: 'pending' | 'in_progress' | 'completed' };

describe.skipIf(!built)('the plan as a route', () => {
    let browser: BrowserPipe | undefined;
    let folder = '';
    let send: <T = Record<string, unknown>>(method: string, params?: Record<string, unknown>) => Promise<T>;
    let call = 0;

    const evaluate = async <T>(expression: string): Promise<T> => {
        const out = await send<{ result?: { value?: T }; exceptionDetails?: unknown }>('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (out.exceptionDetails) {
            throw new Error(JSON.stringify(out.exceptionDetails).slice(0, 400));
        }
        return out.result?.value as T;
    };
    const post = (message: unknown) => evaluate(`window.postMessage(${JSON.stringify(message)}, '*'); new Promise((r) => setTimeout(r, 60))`);
    const step = async (turnId: string, label: string) => {
        const callId = `c${++call}`;
        await post({ type: 'toolStart', turnId, callId, tool: 'write_file', label });
        await post({ type: 'toolEnd', turnId, callId, tool: 'write_file', label, ok: true, denied: false, summary: 'created' });
    };
    const plan = (turnId: string, todos: Todo[]) => post({ type: 'todos', turnId, todos });
    /** Each stop: its words, its state, its line of facts, how many rows it holds, and whether they show. */
    const route = (turnId: string) =>
        evaluate<{ name: string; state: string; meta: string; rows: number; open: boolean }[]>(`(() => {
            const turn = [...document.querySelectorAll('section.turn')].pop();
            return [...turn.querySelectorAll('.route .stop')].map((s) => ({
                name: s.querySelector('.stop-name').textContent,
                state: s.className.replace('stop', '').replace('has-steps', '').trim(),
                meta: s.querySelector('.stop-meta').textContent,
                rows: s.querySelector('.stop-steps').children.length,
                open: !s.querySelector('.stop-steps').hidden,
            }));
        })()`);

    beforeAll(async () => {
        const found = await findBrowser();
        if (!found) {
            return;
        }
        folder = mkdtempSync(path.join(tmpdir(), 'panel-route-'));
        copyFileSync(path.join(DIST, 'webview.js'), path.join(folder, 'webview.js'));
        copyFileSync(path.join(DIST, 'webview.css'), path.join(folder, 'webview.css'));
        writeFileSync(
            path.join(folder, 'index.html'),
            `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="webview.css"><style>:root{--vscode-foreground:#e6e6e6;--vscode-descriptionForeground:#9aa0a6;--vscode-sideBar-background:#181818;--vscode-editor-background:#1e1e1e;--vscode-font-family:'Segoe UI',sans-serif;--vscode-font-size:13px}body{background:#181818;color:#e6e6e6}</style><div id="app"></div><script>window.__sent = []; window.acquireVsCodeApi = () => ({ postMessage: (m) => window.__sent.push(m), getState: () => undefined, setState: () => {} });</script><script src="webview.js"></script>`,
        );
        browser = await BrowserPipe.open(found, { width: 460, height: 860 });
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

    it('puts the work under the stop at work and holds up when the plan is not kept tidy', async () => {
        if (!browser) {
            return;
        }
        const turnId = 'turn-route';
        await post({ type: 'turnStart', turnId, prompt: 'Build the 1 gram jewellery shop demo', tier: 'deep', tierReason: '', pinned: false, playbooks: ['Web app'], at: Date.now() });
        await post({ type: 'notice', turnId, level: 'info', message: 'Understood: A mobile-friendly 1-gram jewellery shop demo.' });
        // Work before any plan: under "Getting ready", folded.
        await step(turnId, 'List .');
        await step(turnId, 'Read src/router.tsx');
        const plan1: Todo[] = [
            { content: 'Types and the store', status: 'in_progress' },
            { content: 'Inventory page with search', status: 'pending' },
            { content: 'Billing: cart, GST invoice PDF, WhatsApp', status: 'pending' },
            { content: 'Pricing: margins and discounts', status: 'pending' },
        ];
        await plan(turnId, plan1);
        await step(turnId, 'Write src/types.ts');
        await step(turnId, 'Write src/lib/store.ts');
        let stops = await route(turnId);
        expect(stops[0]).toMatchObject({ name: 'Getting ready', state: 'completed', rows: 2, open: false });
        expect(stops[1]).toMatchObject({ name: 'Types and the store', state: 'in_progress', meta: 'now · 2 steps so far', rows: 2, open: true });
        expect(stops[2]).toMatchObject({ state: 'pending', rows: 0, meta: '' });
        // The next stop begins: the first folds to its count.
        await plan(turnId, [{ ...plan1[0]!, status: 'completed' }, { ...plan1[1]!, status: 'in_progress' }, plan1[2]!, plan1[3]!]);
        await step(turnId, 'Write src/pages/Inventory.tsx');
        stops = await route(turnId);
        expect(stops[1]).toMatchObject({ state: 'completed', rows: 2, open: false });
        expect(stops[1]!.meta).toMatch(/^2 steps · /);
        expect(stops[2]).toMatchObject({ name: 'Inventory page with search', state: 'in_progress', rows: 1, open: true });
        // The model forgets to mark the next step started: rows go under the first one not done.
        await plan(turnId, [{ ...plan1[0]!, status: 'completed' }, { ...plan1[1]!, status: 'completed' }, plan1[2]!, plan1[3]!]);
        await step(turnId, 'Write src/components/Cart.tsx');
        stops = await route(turnId);
        expect(stops[3]).toMatchObject({ name: 'Billing: cart, GST invoice PDF, WhatsApp', rows: 1, open: true });
        // The plan is rewritten: a renamed stop with no rows keeps its place; one that ran but left the plan stays, done.
        await plan(turnId, [
            { content: 'Types and the store', status: 'completed' },
            { content: 'Billing: cart, GST invoice PDF, WhatsApp', status: 'in_progress' },
            { content: 'Pricing with margins, discounts and GST', status: 'pending' },
            { content: 'Build and check on a phone', status: 'pending' },
        ]);
        stops = await route(turnId);
        expect(stops.map((s) => s.name)).toEqual([
            'Getting ready',
            'Inventory page with search',
            'Types and the store',
            'Billing: cart, GST invoice PDF, WhatsApp',
            'Pricing with margins, discounts and GST',
            'Build and check on a phone',
        ]);
        expect(stops[1]).toMatchObject({ state: 'completed', rows: 1 });
        // Rows already shown never move.
        expect(stops[3]).toMatchObject({ rows: 1, state: 'in_progress' });
        // A done stop opens when pressed.
        await evaluate(`(() => { const s = [...document.querySelectorAll('.route .stop')].find((x) => x.querySelector('.stop-name').textContent === 'Types and the store'); s.querySelector('.stop-head').click(); })()`);
        expect((await route(turnId))[2]).toMatchObject({ open: true });
        if (process.env.FAC_ROUTE_SHOT) {
            await step(turnId, 'Write src/pages/Billing.tsx');
            const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
            writeFileSync(process.env.FAC_ROUTE_SHOT, Buffer.from(shot.data, 'base64'));
        }
        // Every stop done: what comes next (the summary) goes under the route, not into a stop.
        await plan(turnId, ['Types and the store', 'Billing: cart, GST invoice PDF, WhatsApp', 'Pricing with margins, discounts and GST', 'Build and check on a phone'].map((content) => ({ content, status: 'completed' as const })));
        await post({ type: 'text', turnId, delta: 'All done: the app builds and works on a phone.' });
        const summaryInRoute = await evaluate<boolean>(`(() => { const turn = [...document.querySelectorAll('section.turn')].pop(); return [...turn.querySelectorAll('.route')].some((r) => r.textContent.includes('All done: the app builds')); })()`);
        expect(summaryInRoute).toBe(false);
    }, 60_000);

    it('carries the route on into a continued part, at the stop where it paused', async () => {
        if (!browser) {
            return;
        }
        const turnId = 'turn-paused';
        await post({ type: 'turnStart', turnId, prompt: 'Build a quiz maker', tier: 'deep', tierReason: '', pinned: false, playbooks: [], at: Date.now() });
        const todos: Todo[] = [
            { content: 'Questions and scoring', status: 'completed' },
            { content: 'Quiz page', status: 'in_progress' },
            { content: 'Results page', status: 'pending' },
        ];
        await plan(turnId, todos);
        await step(turnId, 'Write src/pages/Quiz.tsx');
        await post({ type: 'turnEnd', turnId, reason: 'budget', steps: 3, durationMs: 1000, tokens: 1000, canUndo: false });
        await post({ type: 'turnStart', turnId: 'turn-continued', prompt: 'Continue where you left off.', tier: 'deep', tierReason: '', pinned: false, playbooks: [], at: Date.now() });
        await step('turn-continued', 'Write src/pages/Results.tsx');
        const stops = await route('turn-continued');
        expect(stops.map((s) => [s.name, s.state])).toEqual([
            ['Questions and scoring', 'completed'],
            ['Quiz page', 'in_progress'],
            ['Results page', 'pending'],
        ]);
        expect(stops[1]).toMatchObject({ rows: 1, open: true });
    }, 60_000);
});
