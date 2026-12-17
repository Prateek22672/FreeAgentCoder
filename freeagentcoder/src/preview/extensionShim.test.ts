import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findBrowser } from './checkPage';
import { findExtension } from './extensionShim';
import { PagePreviews } from './pages';
import { pressProblems } from './pressTest';

/**
 * 16 Dec: a reading-list extension's popup, checked as a plain page, threw "Cannot read properties of undefined
 * (reading 'sendMessage')" every time; the agent was sent back to fix it until it paused at 513K tokens.
 */

const MANIFEST = JSON.stringify({
    manifest_version: 3,
    name: 'Reading list',
    version: '1.0.0',
    permissions: ['storage', 'activeTab', 'scripting'],
    action: { default_popup: 'popup/popup.html' },
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'] }],
});

// Classic scripts, both with a top-level `const KEY`: loaded into one page they would clash.
const BACKGROUND = `const KEY = 'list';
chrome.runtime.onInstalled.addListener(() => { chrome.storage.local.set({ [KEY]: [{ title: 'Welcome to your list', url: 'https://example.org/' }] }); });
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'get-list':
      chrome.storage.local.get(KEY).then((data) => sendResponse(data[KEY] || []));
      return true;
    case 'save': {
      chrome.storage.local.get({ [KEY]: [] }, (data) => {
        const list = [...data[KEY], { title: message.title, url: message.url }];
        chrome.storage.local.set({ [KEY]: list }, () => sendResponse(list));
      });
      return true;
    }
  }
});`;

const CONTENT = `chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'page-info') sendResponse({ heading: document.querySelector('h1') ? document.querySelector('h1').textContent : '' });
});`;

const POPUP_HTML = '<!doctype html><html><head><meta charset="utf-8"><title>Reading List</title></head><body><h1>Reading list</h1><button id="save">Save page</button><ul id="list"></ul><p id="note"></p><script src="popup.js"></script></body></html>';

const POPUP_JS = `const KEY = 'popup';
const list = document.getElementById('list');
const render = (items) => { list.innerHTML = ''; items.forEach((item) => { const li = document.createElement('li'); li.textContent = item.title; list.append(li); }); };
chrome.runtime.sendMessage({ type: 'get-list' }).then(render);
document.getElementById('save').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const info = await chrome.tabs.sendMessage(tab.id, { type: 'page-info' });
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => document.title });
  document.getElementById('note').textContent = info.heading + ' / ' + result;
  render(await chrome.runtime.sendMessage({ type: 'save', title: tab.title, url: tab.url }));
});`;

describe('a browser extension', () => {
    it('is found from its popup, with its scripts as addresses in the served folder', async () => {
        const base = await mkdtemp(path.join(tmpdir(), 'fac-ext-find-'));
        try {
            await mkdir(path.join(base, 'reader', 'popup'), { recursive: true });
            await writeFile(path.join(base, 'reader', 'manifest.json'), MANIFEST);
            await writeFile(path.join(base, 'plain.html'), '<!doctype html><title>Plain</title>');
            const setup = await findExtension(base, path.join(base, 'reader', 'popup', 'popup.html'));
            expect(setup?.dir).toBe(path.join(base, 'reader'));
            expect(setup?.background).toEqual(['/background.js']);
            expect(setup?.content).toEqual(['/content.js']);
            expect(setup?.module).toBe(false);
            expect(await findExtension(base, path.join(base, 'plain.html'))).toBeUndefined();
        } finally {
            await rm(base, { recursive: true, force: true });
        }
    });

    describe('in a real browser', async () => {
        const browser = await findBrowser();
        let base: string;

        beforeAll(async () => {
            base = await mkdtemp(path.join(tmpdir(), 'fac-ext-'));
            await mkdir(path.join(base, 'popup'), { recursive: true });
            await writeFile(path.join(base, 'manifest.json'), MANIFEST);
            await writeFile(path.join(base, 'background.js'), BACKGROUND);
            await writeFile(path.join(base, 'content.js'), CONTENT);
            await writeFile(path.join(base, 'popup', 'popup.html'), POPUP_HTML);
            await writeFile(path.join(base, 'popup', 'popup.js'), POPUP_JS);
        });

        afterAll(async () => {
            await rm(base, { recursive: true, force: true });
        });

        it.skipIf(!browser)(
            'loads the popup with its background answering, and no errors',
            async () => {
                const previews = new PagePreviews();
                const report = await previews.check(base, 'popup/popup.html');
                previews.dispose();
                expect(report!.errors).toEqual([]);
                // Saved by the background on install, read back through a message.
                expect(report!.text).toContain('Welcome to your list');
                // The stand-in builds frames from strings: none of it is read as the page's title or text.
                expect(report!.title).toBe('Reading List');
                expect(report!.text).not.toMatch(/__facExt|sample article/);
            },
            90_000,
        );

        it.skipIf(!browser)(
            'saves the current tab when Save page is pressed',
            async () => {
                const previews = new PagePreviews();
                const report = await previews.pressTest(base, 'popup/popup.html', { maxMs: 30_000 });
                previews.dispose();
                expect(report!.pageErrors).toEqual([]);
                expect(report!.results.length).toBeGreaterThan(0);
                expect(pressProblems(report!)).toEqual([]);
            },
            90_000,
        );

        it.skipIf(!browser)(
            'still reports a mistake in the background script',
            async () => {
                const broken = path.join(base, 'broken');
                await mkdir(path.join(broken, 'popup'), { recursive: true });
                await writeFile(path.join(broken, 'manifest.json'), MANIFEST);
                await writeFile(path.join(broken, 'background.js'), `${BACKGROUND}\nconst settings = undefined;\nObject.keys(settings);`);
                await writeFile(path.join(broken, 'content.js'), CONTENT);
                await writeFile(path.join(broken, 'popup', 'popup.html'), POPUP_HTML);
                await writeFile(path.join(broken, 'popup', 'popup.js'), POPUP_JS);
                const previews = new PagePreviews();
                const report = await previews.check(base, 'broken/popup/popup.html');
                previews.dispose();
                expect(report!.errors.join('\n')).toMatch(/Cannot convert undefined or null to object/);
            },
            90_000,
        );
    });
});
