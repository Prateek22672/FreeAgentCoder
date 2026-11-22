/**
 * What a brief gets, as a picture: for each brief, the starter create_project would make (the same writeFiles, with the
 * person's request), built and its home page screenshotted in Chrome at desktop width. For comparing kinds of app side
 * by side (22 Nov, the owner: "the same design irrespective of the category").
 *
 *   npx tsx packages/core/scripts/brief-shots.ts --base <a built Vite project with node_modules> [--out <folder>]
 *
 * The base project lends its package.json and node_modules (a release-check project create_project made).
 */
import { execSync } from 'node:child_process';
import { existsSync, promises as fs, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { writeFiles } from '../src/node/scaffold';
import { BrowserPipe } from '../../../freeagentcoder/src/preview/browserPipe';

const BRIEFS: { id: string; name: string; description: string; request: string }[] = [
  { id: 'pet-salon', name: 'Paws & Glow', description: 'A booking app for a small pet grooming salon', request: "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking, a services list with prices in rupees, and a simple landing page. Front end only." },
  { id: 'tuition', name: 'FeeBook', description: 'Students and monthly fees for a home tuition teacher', request: 'Make a small app for a home tuition teacher: students, monthly fees paid or due in rupees, who still owes, a dashboard of the month. Front end only.' },
  { id: 'restaurant', name: 'Saffron Table', description: 'Menu and table reservations for a restaurant', request: 'A restaurant app with its menu and table reservations. Front end only.' },
  { id: 'notes', name: 'Notebook', description: 'Write and keep your notes', request: 'A notes app to write and keep notes. Front end only.' },
  { id: 'clinic', name: 'SmileCare', description: 'Appointments for a small dental clinic', request: 'A dental clinic appointments app. Front end only.' },
  { id: 'gym', name: 'IronHouse', description: 'Members, plans and class bookings for a gym', request: 'A gym app: members and their plans, class bookings, and a public home page where people can see plans and book a free trial class. Front end only.' },
  { id: 'jewellery-desk', name: 'Gram Desk', description: 'Inventory, billing and GST invoices for a 1 gram jewellery shop', request: 'A desk for my 1 gram jewellery shop: stock, billing with GST invoices, and a dashboard of the day. Front end only.' },
];

function serve(dir: string): Promise<{ origin: string; close: () => void }> {
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    let file = path.join(dir, decodeURIComponent(url.pathname));
    if (!path.extname(file) || !existsSync(file)) file = path.join(dir, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ origin: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => server.close() })));
}

async function shoot(browser: string, url: string, file: string): Promise<void> {
  const pipe = await BrowserPipe.open(browser, { width: 1440, height: 1000 });
  try {
    const { targetId } = await pipe.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await pipe.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    const send = <T>(method: string, params: Record<string, unknown> = {}) => pipe.send<T>(method, params, sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url });
    for (let i = 0; i < 40; i++) {
      const ready = await send<{ result?: { value?: boolean } }>('Runtime.evaluate', { expression: "document.readyState === 'complete' && document.fonts.status === 'loaded'", returnByValue: true });
      if (ready.result?.value) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 800));
    const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(file, Buffer.from(shot.data, 'base64'));
  } finally {
    await pipe.close();
  }
}

async function main(): Promise<void> {
  const value = (flag: string) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : undefined);
  const base = value('--base');
  if (!base) throw new Error('Pass --base <a built Vite project with node_modules>.');
  const out = path.resolve(value('--out') ?? path.join(tmpdir(), 'fac-brief-shots'));
  await fs.mkdir(out, { recursive: true });
  const browser = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => existsSync(p));
  if (!browser) throw new Error('No Chrome or Edge.');
  const work = path.join(tmpdir(), 'fac-brief-shots-app');
  for (const brief of BRIEFS) {
    await fs.rm(work, { recursive: true, force: true });
    await fs.mkdir(work, { recursive: true });
    for (const file of ['package.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'vite.config.ts']) {
      if (existsSync(path.join(base, file))) await fs.copyFile(path.join(base, file), path.join(work, file));
    }
    await fs.symlink(path.join(base, 'node_modules'), path.join(work, 'node_modules'), 'junction');
    await writeFiles('react', work, brief.name, brief.description, undefined, undefined, 'node', brief.request);
    try {
      execSync('npx tsc -b && npx vite build', { cwd: work, stdio: 'pipe', timeout: 300_000 });
    } catch (error) {
      console.log(`${brief.id}: build failed\n${String((error as { stdout?: Buffer }).stdout ?? '').slice(0, 800)}`);
      continue;
    }
    const design = existsSync(path.join(work, 'DESIGN.md')) ? readFileSync(path.join(work, 'DESIGN.md'), 'utf8') : '(a business site: the landing design, no DESIGN.md)';
    const kind = /## What kind of product\n\n- What it is: ([^(]+)/.exec(design)?.[1]?.trim() ?? 'no product matched';
    const server = await serve(path.join(work, 'dist'));
    try {
      await shoot(browser, `${server.origin}/`, path.join(out, `${brief.id}.png`));
    } finally {
      server.close();
    }
    console.log(`${brief.id}: ${kind} -> ${path.join(out, `${brief.id}.png`)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
