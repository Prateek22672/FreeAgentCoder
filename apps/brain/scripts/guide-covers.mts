/**
 * Makes the poster of every guide as two WebP files (1600 and 800 wide) in public/media/guides, from components/guide/Cover.tsx.
 *   npx tsx scripts/guide-covers.mts            all of them
 *   npx tsx scripts/guide-covers.mts slug …     only these
 * It needs Chrome or Edge on this computer, and the internet once for the site's font.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CoverArt } from '../components/guide/Cover';
import { COVERS } from '../lib/articles/covers';

// tsx turns the drawing into React.createElement calls, so React has to be there by name.
(globalThis as { React?: unknown }).React = React;
const only = process.argv.slice(2);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'media', 'guides');
mkdirSync(out, { recursive: true });
const browser = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((file) => existsSync(file));
if (!browser) throw new Error('No Chrome or Edge found.');
const profile = mkdtempSync(path.join(os.tmpdir(), 'covers-'));
const child = spawn(browser, ['--headless=new', '--disable-gpu', '--mute-audio', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const address = await new Promise<string>((done) => {
    let text = '';
    child.stderr!.on('data', (data) => { text += String(data); const found = /ws:\/\/\S+/.exec(text); if (found) done(found[0]); });
});
const page = ((await (await fetch(`http://127.0.0.1:${new URL(address).port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[]).find((entry) => entry.type === 'page')!;
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done) => (socket.onopen = done));
let id = 0;
const waiting = new Map<number, (value: any) => void>();
socket.onmessage = (event) => { const message = JSON.parse(String(event.data)); waiting.get(message.id)?.(message.result ?? message.error); };
const send = (method: string, params: object = {}) => new Promise<any>((done) => { waiting.set(++id, done); socket.send(JSON.stringify({ id, method, params })); });

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
const tree = (await send('Page.getFrameTree')).frameTree.frame.id;
await send('Page.setDocumentContent', { frameId: tree, html: '<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@600;700&display=block"><body style="margin:0"><div id="a"></div>' });
await new Promise((done) => setTimeout(done, 1500));
let made = 0;
for (const [slug, cover] of Object.entries(COVERS)) {
    if (only.length && !only.includes(slug)) continue;
    const html = renderToStaticMarkup(React.createElement(CoverArt, { cover }));
    await send('Runtime.evaluate', { expression: `document.getElementById('a').innerHTML=${JSON.stringify(html)};document.fonts.ready.then(()=>Promise.all([document.fonts.load('700 100px "Inter Tight"'),document.fonts.load('600 60px "Inter Tight"')])).then(()=>1)`, awaitPromise: true });
    for (const width of [1600, 800]) {
        const shot = await send('Page.captureScreenshot', { format: 'webp', quality: 84, clip: { x: 0, y: 0, width: 1600, height: 900, scale: width / 1600 } });
        writeFileSync(path.join(out, `${slug}-${width}.webp`), Buffer.from(shot.data, 'base64'));
    }
    made++;
}
console.log(`${made} posters made.`);
child.kill();
setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser still holds it */ } process.exit(0); }, 400);
