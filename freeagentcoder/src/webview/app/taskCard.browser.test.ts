import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserPipe } from '../../preview/browserPipe';
import { findBrowser } from '../../preview/checkPage';

/**
 * The start of a task in one card (21 Nov: six rows came before any work), on the panel as it ships (dist/webview.js)
 * in a real browser. FAC_CARD_SHOT=<file.png> saves a picture of it. Skipped when it has not been built or there is no
 * browser.
 */
const DIST = path.resolve(__dirname, '../../../dist');
const built = existsSync(path.join(DIST, 'webview.js'));

describe.skipIf(!built)('the task card', () => {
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
    const post = (message: unknown) => evaluate(`window.postMessage(${JSON.stringify(message)}, '*'); new Promise((r) => setTimeout(r, 80))`);

    beforeAll(async () => {
        const found = await findBrowser();
        if (!found) {
            return;
        }
        folder = mkdtempSync(path.join(tmpdir(), 'panel-card-'));
        copyFileSync(path.join(DIST, 'webview.js'), path.join(folder, 'webview.js'));
        copyFileSync(path.join(DIST, 'webview.css'), path.join(folder, 'webview.css'));
        writeFileSync(
            path.join(folder, 'index.html'),
            `<!doctype html><link rel="stylesheet" href="webview.css"><style>:root{--vscode-foreground:#1f2328;--vscode-descriptionForeground:#656d76;--vscode-sideBar-background:#ffffff;--vscode-editor-background:#ffffff;--vscode-font-family:'Segoe UI',sans-serif;--vscode-font-size:13px}body{background:#fff;color:#1f2328}</style><div id="app"></div><script>window.__sent = []; window.acquireVsCodeApi = () => ({ postMessage: (m) => window.__sent.push(m), getState: () => undefined, setState: () => {} });</script><script src="webview.js"></script>`,
        );
        browser = await BrowserPipe.open(found, { width: 460, height: 640 });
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

    it('puts what it is doing, its facts and its notes in one card, and a model switch before work as a dot', async () => {
        if (!browser) {
            return;
        }
        const turnId = 'turn-card';
        await post({ type: 'turnStart', turnId, prompt: 'Hello bro, I want a single page website for a 1 gram jewellery shop demo…', tier: 'deep', grade: 'hard', tierReason: 'A long brief with many parts', pinned: false, playbooks: ['Web app'], at: 1 });
        await post({ type: 'notice', turnId, level: 'info', message: 'Understood: Create a mobile-friendly single-page React demo for a 1-gram jewellery shop: inventory, cart, a GST invoice as a PDF sent on WhatsApp, and pricing with margins. You will get: a zip of the project.' });
        await post({ type: 'notice', turnId, level: 'info', message: 'Estimate: about 12 to 25 minutes (typical for builds from a long brief).' });
        await post({ type: 'notice', turnId, level: 'info', message: 'Platform notes: GitHub, Vercel' });
        await post({ type: 'notice', turnId, level: 'info', message: 'Optional: connect GitHub in Settings → MCP servers, and a task can start from an issue.' });
        await post({ type: 'notice', turnId, level: 'info', message: 'gemini:gemini-3.8-flash (Agentic CLI) failed (busy at the provider); switching to gemini:gemini-3.7-flash (Agentic CLI).' });
        await post({ type: 'model', turnId, providerLabel: 'Gemini', model: 'gemini-3.7-flash', keyLabel: 'Agentic CLI' });
        const view = await evaluate<{ title: string; facts: string[]; summary: string; switched: boolean; rows: number; headerChips: number; details: number }>(`(() => {
            const card = document.querySelector('.task-card');
            return {
                title: card?.querySelector('.task-title')?.textContent ?? '',
                facts: [...(card?.querySelectorAll('.task-fact:not([hidden])') ?? [])].map((f) => f.textContent),
                summary: card?.querySelector('.task-details summary')?.textContent ?? '',
                switched: !!card && !card.querySelector('.task-switched').hidden,
                rows: document.querySelectorAll('.agent-body > .fallback, .agent-body > .notice').length,
                headerChips: document.querySelectorAll('.agent-header .chip:not([hidden])').length,
                details: card?.querySelectorAll('.fallback-list > div').length ?? 0,
            };
        })()`);
        expect(view.title).toBe('Create a mobile-friendly single-page React demo for a 1-gram jewellery shop: inventory, cart, a GST invoice as a PDF sent on WhatsApp, and pricing with margins.');
        // The estimate says it is one ("about"), never a bare "12–25 min" that could read as time gone.
        expect(view.facts).toEqual(['Web app', 'thinks harder', 'about 12–25 min', 'Gemini 3.7 Flash']);
        expect(view.summary).toBe('Details and 2 tips');
        expect(view.switched).toBe(true);
        // No setup rows, no switch row, no chips in the header: the card holds them.
        expect(view.rows).toBe(0);
        expect(view.headerChips).toBe(0);
        expect(view.details).toBe(5);
        // During work too, waits and switches never become rows (21 Nov: four "per-minute limit; waiting 10s" rows and raw ids
        // read as failures): the model in the card follows, and a wait says so on the status line.
        await post({ type: 'toolStart', turnId, callId: 'c1', tool: 'list_dir', label: 'List .' });
        await post({ type: 'notice', turnId, level: 'info', message: 'gemini:gemini-3.7-flash (Agentic CLI) failed (rate limit); switching to nvidia:nvidia/nemotron-3-ultra-550b-a55b (Agentic CLI).' });
        await post({ type: 'notice', turnId, level: 'info', message: 'nvidia:nvidia/nemotron-3-ultra-550b-a55b (Agentic CLI) hit its per-minute limit; waiting 10s on it rather than switching models…' });
        const waiting = await evaluate<string>("document.querySelector('.status-line, .status')?.textContent ?? ''");
        await post({ type: 'notice', turnId, level: 'info', message: 'nvidia:z-ai/glm-5.3 (Agentic CLI) is unavailable; using nvidia:nvidia/nemotron-3-ultra-550b-a55b instead.' });
        await post({ type: 'notice', turnId, level: 'info', message: 'Gemini · Agentic CLI is out of today’s free requests, so your other keys carry on.' });
        const after = await evaluate<{ rows: string[]; model: string; title: string }>(`(() => ({
            rows: [...document.querySelectorAll('.agent-body > .fallback, .agent-body > .notice')].map((r) => r.textContent),
            model: document.querySelector('.task-model-name')?.textContent ?? '',
            title: document.querySelector('.task-model')?.title ?? '',
        }))()`);
        expect(after.rows).toEqual([]);
        expect(after.model).toBe('Nemotron 3 Ultra');
        expect(after.title).toMatch(/^Switched 3 times: free models take turns/);
        expect(waiting).toContain('Waiting 10s for the model');
        // In a narrow panel (21 Nov, about 330 px) the facts wrap with no stray separator starting a line.
        await send('Emulation.setDeviceMetricsOverride', { width: 330, height: 640, deviceScaleFactor: 1, mobile: false });
        await new Promise((resolve) => setTimeout(resolve, 150));
        const lineStarts = await evaluate<string[]>(`(() => {
            const facts = [...document.querySelectorAll('.task-fact:not([hidden])')];
            const tops = facts.map((f) => f.getBoundingClientRect().top);
            return facts.filter((f, i) => i === 0 || tops[i] > tops[i - 1] + 2).map((f) => f.textContent.trim());
        })()`);
        expect(lineStarts.every((t) => /^[A-Za-z0-9]/.test(t))).toBe(true);
        if (process.env.FAC_CARD_SHOT) {
            await post({ type: 'toolEnd', turnId, callId: 'c1', tool: 'list_dir', label: 'List .', ok: true, denied: false, summary: '25 entries' });
            const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
            writeFileSync(process.env.FAC_CARD_SHOT, Buffer.from(shot.data, 'base64'));
        }
    }, 30_000);
});
