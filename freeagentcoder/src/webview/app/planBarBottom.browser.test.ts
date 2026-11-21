import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserPipe } from '../../preview/browserPipe';
import { findBrowser } from '../../preview/checkPage';

/**
 * The owner's two asks (22 Nov), on the panel as it ships (dist/webview.js) in a real browser: the plan's progress bar at
 * the bottom of the chat (at the top it covered rows and met the running-servers panel), and a close button on that panel.
 * FAC_PLANBAR_SHOT=<file.png> saves a picture. Skipped when it has not been built or there is no browser.
 */
const DIST = path.resolve(__dirname, '../../../dist');
const built = existsSync(path.join(DIST, 'webview.js'));

describe.skipIf(!built)('the plan bar and the running-servers panel', () => {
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
    const post = (message: unknown) => evaluate(`window.postMessage(${JSON.stringify(message)}, '*'); new Promise((r) => setTimeout(r, 60))`);

    beforeAll(async () => {
        const found = await findBrowser();
        if (!found) {
            return;
        }
        folder = mkdtempSync(path.join(tmpdir(), 'panel-planbar-'));
        copyFileSync(path.join(DIST, 'webview.js'), path.join(folder, 'webview.js'));
        copyFileSync(path.join(DIST, 'webview.css'), path.join(folder, 'webview.css'));
        writeFileSync(
            path.join(folder, 'index.html'),
            `<!doctype html><link rel="stylesheet" href="webview.css"><style>:root{--vscode-foreground:#cccccc;--vscode-descriptionForeground:#9d9d9d;--vscode-sideBar-background:#181818;--vscode-editor-background:#1f1f1f;--vscode-font-family:'Segoe UI',sans-serif;--vscode-font-size:13px}html,body{height:100%;margin:0;background:#181818;color:#ccc}</style><div id="app"></div><script>window.acquireVsCodeApi = () => ({ postMessage: () => {}, getState: () => undefined, setState: () => {} });</script><script src="webview.js"></script>`,
        );
        browser = await BrowserPipe.open(found, { width: 460, height: 720 });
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

    it('shows the plan bar at the bottom of the chat, and the servers panel closes with its own button', async () => {
        if (!browser) {
            return;
        }
        const turnId = 't-bar';
        await post({ type: 'turnStart', turnId, prompt: 'Make a booking app for a small pet grooming salon', tier: 'deep', at: Date.now() - 60_000 });
        const todos = [
            { content: 'Set up the app', status: 'completed' },
            { content: 'Build the bookings page', status: 'completed' },
            { content: 'Add the services list', status: 'completed' },
            { content: 'Test the app in the browser', status: 'in_progress' },
        ];
        await post({ type: 'todos', turnId, todos });
        // Enough work for the plan's title row to scroll out of view.
        for (let i = 0; i < 24; i++) {
            await post({ type: 'toolStart', turnId, callId: `c${i}`, tool: 'read_file', label: `Read src/part${i}.tsx` });
            await post({ type: 'toolEnd', turnId, callId: `c${i}`, tool: 'read_file', label: `Read src/part${i}.tsx`, ok: true, denied: false, summary: '40 lines' });
        }
        await evaluate("(() => { const s = document.querySelector('.scroller, .chat-body > div'); s.scrollTop = s.scrollHeight; })(); new Promise((r) => setTimeout(r, 250))");
        const bar = await evaluate<{ hidden: boolean; gapToBottom: number; topHalf: boolean; label: string }>(`(() => {
            const bar = document.querySelector('.plan-bar');
            const body = document.querySelector('.chat-body').getBoundingClientRect();
            const r = bar.getBoundingClientRect();
            return { hidden: bar.hidden, gapToBottom: Math.round(body.bottom - r.bottom), topHalf: r.top < body.top + body.height / 2, label: bar.querySelector('.plan-bar-label')?.textContent ?? '' };
        })()`);
        expect(bar.hidden).toBe(false);
        expect(bar.label).toBe('Step 4 of 4');
        expect(bar.gapToBottom).toBeLessThanOrEqual(12);
        expect(bar.topHalf).toBe(false);
        // The newest row stays above the bar, not under it.
        await new Promise((resolve) => setTimeout(resolve, 150));
        const clear = await evaluate<boolean>(`(() => {
            const rows = [...document.querySelectorAll('.transcript .tool, .transcript [class*=tool]')];
            const last = rows[rows.length - 1];
            return !!last && last.getBoundingClientRect().bottom <= document.querySelector('.plan-bar').getBoundingClientRect().top + 1;
        })()`);
        expect(clear).toBe(true);

        await post({ type: 'servers', servers: [{ port: 8080, url: 'http://localhost:8080', pid: 4242, project: 'test_6.9', tool: 'Python', ours: true }] });
        await evaluate("document.querySelector('.running-pill').click(); new Promise((r) => setTimeout(r, 120))");
        const opened = await evaluate<boolean>("!document.querySelector('.running-panel').hidden");
        expect(opened).toBe(true);
        if (process.env.FAC_PLANBAR_SHOT) {
            const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
            writeFileSync(process.env.FAC_PLANBAR_SHOT, Buffer.from(shot.data, 'base64'));
        }
        await evaluate("document.querySelector('.running-panel button[aria-label=\"Close\"]').click(); new Promise((r) => setTimeout(r, 80))");
        expect(await evaluate<boolean>("document.querySelector('.running-panel').hidden")).toBe(true);
    }, 60_000);
});
