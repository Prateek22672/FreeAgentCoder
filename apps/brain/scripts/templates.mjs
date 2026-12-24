/**
 * Takes the picture of every design template in public/templates (upright, 900 by 1200, as webp).
 * Run it after a template changes:  node scripts/templates.mjs [id ...]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const sharp = createRequire(import.meta.url)('sharp');
const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'templates');
const only = process.argv.slice(2);
const names = readdirSync(folder).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)).filter((n) => !only.length || only.includes(n));
const browser = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
if (!browser) throw new Error('Edge or Chrome is needed to take the pictures.');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const port = await new Promise((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const profile = mkdtempSync(path.join(tmpdir(), 'templates-'));
const child = spawn(browser, ['--headless=new', '--mute-audio', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
try {
    for (let i = 0; i < 80; i++) { try { await fetch(`http://127.0.0.1:${port}/json/version`); break; } catch { await wait(200); } }
    await Promise.all(names.map(async (name) => {
        const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
        const ws = new WebSocket(tab.webSocketDebuggerUrl);
        await new Promise((r) => { ws.onopen = r; });
        let id = 0;
        const waiting = new Map();
        ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) waiting.get(d.id)?.(d.result ?? d.error); };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
        await send('Page.enable');
        await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 1200, deviceScaleFactor: 1, mobile: false });
        // Things that move are taken where they come to rest.
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        await send('Page.navigate', { url: pathToFileURL(path.join(folder, `${name}.html`)).href });
        await wait(1200);
        await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => 1)', awaitPromise: true });
        await wait(600);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        const file = path.join(folder, `${name}.webp`);
        await sharp(Buffer.from(shot.data, 'base64')).resize(720).webp({ quality: 82 }).toFile(file);
        console.log(`${name}: ${Math.round(statSync(file).size / 1024)} KB`);
        ws.close();
    }));
} finally {
    child.kill();
    await wait(400);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* still closing; the system clears its own temp folder */ }
}
