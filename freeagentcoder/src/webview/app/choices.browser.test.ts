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
