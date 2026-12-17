import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserPipe } from '../../preview/browserPipe';
import { findBrowser } from '../../preview/checkPage';

/**
 * The redesign brief's audit (16 Dec), on the panel as it ships (dist/webview.js) in a real browser: Fyx's island says
 * how a task really ended (a pause, a Stop or a failure is not "Done"), shows no share made up from the clock, and
 * nothing written into the box wipes what the person typed. Skipped when it has not been built or there is no browser.
 */
const DIST = path.resolve(__dirname, '../../../dist');
const built = existsSync(path.join(DIST, 'webview.js'));

describe.skipIf(!built)('the panel tells the truth', () => {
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
    const island = () =>
        evaluate<{ label: string; live: string; why: string | null; spin: boolean; fill: string }>(`(() => {
            const el = document.querySelector('.fyx-island');
            return { label: el.querySelector('.isle-label').textContent, live: el.getAttribute('data-live'), why: el.getAttribute('data-why'), spin: el.classList.contains('spin'), fill: el.querySelector('.isle-bar i').style.width };
        })()`);
    const end = (turnId: string, reason: string) => post({ type: 'turnEnd', turnId, reason, steps: 3, durationMs: 60_000, tokens: 1000, files: [], canUndo: false });

    beforeAll(async () => {
        const found = await findBrowser();
        if (!found) {
            return;
        }
        folder = mkdtempSync(path.join(tmpdir(), 'panel-truth-'));
        copyFileSync(path.join(DIST, 'webview.js'), path.join(folder, 'webview.js'));
        copyFileSync(path.join(DIST, 'webview.css'), path.join(folder, 'webview.css'));
        writeFileSync(
            path.join(folder, 'index.html'),
            `<!doctype html><link rel="stylesheet" href="webview.css"><style>html,body{height:100%;margin:0;background:#181818;color:#ccc}</style><div id="app"></div><script>window.__sent = []; window.acquireVsCodeApi = () => ({ postMessage: (m) => window.__sent.push(m), getState: () => undefined, setState: () => {} });</script><script src="webview.js"></script>`,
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

    it('says Paused, Stopped or Not finished, and Done only for a finished task', async () => {
        if (!browser) {
            return;
        }
        const cases: [string, string, string | null][] = [
            ['budget', 'Paused', 'paused'],
            ['max_steps', 'Paused', 'paused'],
            ['aborted', 'Stopped', 'stopped'],
            ['error', 'Not finished', 'failed'],
            ['completed', 'Done', null],
        ];
        for (const [reason, label, why] of cases) {
            const turnId = `t-${reason}`;
            await post({ type: 'turnStart', turnId, prompt: 'Make a bookings desk for a dental clinic', tier: 'deep', at: Date.now() });
            // No plan yet: the border and the bar run round, they do not sit at a share made up from the clock.
            await post({ type: 'notice', turnId, message: 'Estimate: about 9 to 13 minutes' });
            const working = await island();
            expect(working.live).toBe('working');
            expect(working.spin).toBe(true);
            expect(working.fill).toBe('');
            // No countdown from the estimate (17 Dec: "~12m left" was the estimate restated, not the task's pace): a time
            // left comes only from the plan's own pace (taskTime.ts), and with no plan the pill just says Working.
            expect(working.label).toBe('Working');
            await end(turnId, reason);
            const after = await island();
            expect(after.label).toBe(label);
            expect(after.why).toBe(why);
            expect(after.live).toBe(why ? 'ended' : 'done');
            if (reason === 'error') {
                // A task that did not finish offers Try again, which sends the chat's own Continue.
                const before = await evaluate<number>('window.__sent.length');
                const pressed = await evaluate<boolean>("(() => { const b = [...document.querySelectorAll('.fyx-island .isle-actions button')].find((x) => x.textContent.trim() === 'Try again'); b?.click(); return !!b; })()");
                expect(pressed).toBe(true);
                expect(await evaluate<string[]>(`window.__sent.slice(${before}).map((m) => m.type)`)).toContain('continue');
            }
        }
    }, 60_000);

    it('holds a build whose keys look short with a bar, a line a key, Start anyway and Add a free key', async () => {
        if (!browser) {
            return;
        }
        const turnId = 't-keys';
        const backAt = Date.now() + 3 * 3_600_000;
        await post({ type: 'turnStart', turnId, prompt: 'Build a billing desk for my jewellery shop', tier: 'fast', tierReason: '', pinned: false, playbooks: [], at: Date.now(), quiet: true });
        await post({
            type: 'keyCheck',
            turnId,
            level: 'tight',
            title: 'Your best models may not last this whole build',
            detail: 'A build like this takes about 35 model requests. Your strongest models have about 8 left today; after that it carries on with NVIDIA, which is slower. You have 2 keys: builds run best with 4 to 6, each from its own account.',
            need: 35,
            strongLeft: 8,
            sources: [
                { name: 'Gemini · Personal', left: 8, models: 5, spentModels: 4, backAt },
                { name: 'NVIDIA · Work', models: 2, spentModels: 0 },
            ],
        });
        await post({ type: 'turnEnd', turnId, reason: 'completed', steps: 0, durationMs: 5, tokens: 0, files: [], canUndo: false, quiet: true });
        const card = await evaluate<{ have: string; lines: string[]; buttons: string[] }>(`(() => {
            const card = document.querySelector('.card.keycheck');
            return { have: card.querySelector('.keycheck-have').style.width, lines: [...card.querySelectorAll('.keycheck-list li')].map((li) => li.textContent), buttons: [...card.querySelectorAll('.turn-actions button')].map((b) => b.textContent.trim()) };
        })()`);
        expect(parseFloat(card.have)).toBeCloseTo((8 / 35) * 100, 1);
        expect(card.lines[0]).toMatch(/^Gemini · Personal8 left today · 4 of 5 models used up until /);
        expect(card.lines[1]).toBe('NVIDIA · Workno daily limit: carries on, slower');
        expect(card.buttons).toEqual(['Start anyway', 'Add a free key']);
        if (process.env.FAC_KEYCHECK_SHOT) {
            await evaluate("document.querySelector('.card.keycheck').scrollIntoView({ block: 'center' }); new Promise((r) => setTimeout(r, 200))");
            const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
            writeFileSync(process.env.FAC_KEYCHECK_SHOT, Buffer.from(shot.data, 'base64'));
        }
        await evaluate("document.querySelector('.card.keycheck .turn-actions button').click(); new Promise((r) => setTimeout(r, 60))");
        expect(await evaluate<string[]>('window.__sent.map((m) => m.type)')).toContain('keyCheckGo');
        expect(await evaluate<boolean>("document.querySelector('.card.keycheck .turn-actions button').disabled")).toBe(true);
    }, 30_000);

    it('keeps typed words when a prefill or another suggestion comes in', async () => {
        if (!browser) {
            return;
        }
        const value = () => evaluate<string>("document.querySelector('.composer-input').value");
        await evaluate("(() => { const box = document.querySelector('.composer-input'); box.value = 'make the header blue'; box.dispatchEvent(new Event('input', { bubbles: true })); })()");
        await post({ type: 'focusInput', prefill: 'Fix this: ' });
        expect(await value()).toBe('make the header blue\n\nFix this: ');
        // A second one swaps only what the first put there.
        await post({ type: 'focusInput', prefill: 'Run the project and open it in a preview' });
        expect(await value()).toBe('make the header blue\n\nRun the project and open it in a preview');
        // An empty box just takes it.
        await evaluate("(() => { const box = document.querySelector('.composer-input'); box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); })()");
        await post({ type: 'focusInput', prefill: 'Build ' });
        expect(await value()).toBe('Build ');
    }, 30_000);
});
