/**
 * The design kit, as the owner can see it (21 Nov: "how can we see the kit's capability and the designs extracted?").
 * For each app family it writes the starter create_project makes (the same writeFiles), adds a page with every kit part
 * and one with the landing sections, builds it, and screenshots it at desktop and phone width. Then it writes one local
 * page, docs/research/design-kit/index.html: each family in its own colours and fonts, every reference picture the owner
 * sent with what was learned from it and which part of the kit it became, and what is still missing.
 *
 *   npx tsx packages/core/scripts/kit-gallery.ts [--base <a built Vite project with node_modules>]
 *
 * The base project lends its package.json and node_modules (a project create_project made: React, React Router,
 * Tailwind 4, Vite). By default the newest release-check project that has node_modules.
 */
import { execSync } from 'node:child_process';
import { existsSync, promises as fs, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { APP_FAMILIES, type AppFamily } from '../src/design/appFamilies';
import { APP_SECTIONS_TSX } from '../src/design/appSections';
import { DESIGN_REFERENCES } from '../src/design/references';
import { deskKitTsx } from '../src/design/deskFrame';
import { appDesign, deskFor, landingPlan, writeFiles } from '../src/node/scaffold';
// The panel's own DevTools pipe (node built-ins only), for pictures that wait for the page's styles and fonts.
import { BrowserPipe } from '../../../freeagentcoder/src/preview/browserPipe';

const HERE = import.meta.dirname;
const REPO = path.resolve(HERE, '..', '..', '..');
const OUT = path.join(REPO, 'docs', 'research', 'design-kit');
const SHOTS = path.join(OUT, 'shots');
const WORK = path.join(tmpdir(), 'fac-kit-gallery', 'app');

/** A brief per family that reads as an app (not a business's site), so the app starter is what gets made. */
const BRIEFS: Record<string, { name: string; description: string; request?: string }> = {
  desk: { name: '1 Gram Jewelry Shop', description: 'A jewellery shop desk with inventory, billing and pricing', request: 'Inventory of seven items, billing with a cart and a GST invoice, and pricing with cost price, margins and discounts.' },
  'soft-saas': { name: 'Pulse Analytics', description: 'An analytics app for social media teams to follow reach and engagement' },
  'editorial-luxe': { name: 'Atelier Book', description: 'A private client book for a tailoring atelier: fittings, measurements and orders' },
  airy: { name: 'Learnly', description: 'A learning tracker for students: courses, lessons and progress' },
  night: { name: 'Vault', description: 'A personal money tracker with budgets, goals and spending' },
  'warm-playful': { name: 'Taskbloom', description: 'A project and task board for small teams' },
  corporate: { name: 'Ledgerly', description: 'Track invoices, expenses and cash flow for a small accounting firm' },
};

function findEdge(): string | undefined {
  const candidates =
    process.platform === 'win32'
      ? [
          // Chrome first, as the panel's own checks do: on 21 Nov Edge exited at launch (an update waiting for a restart).
          path.join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return candidates.find((c) => existsSync(c));
}

async function newestBase(): Promise<string | undefined> {
  const runs = path.join(process.env.PUBLIC ?? 'C:\\Users\\Public', 'Documents', 'FreeAgentCoder release check');
  const ids = (await fs.readdir(runs).catch(() => [] as string[])).filter((n) => /^\d{4}-/.test(n)).sort().reverse();
  for (const id of ids) {
    for (const scenario of await fs.readdir(path.join(runs, id)).catch(() => [] as string[])) {
      const dir = path.join(runs, id, scenario);
      if (existsSync(path.join(dir, 'node_modules', 'vite')) && existsSync(path.join(dir, 'node_modules', '@tailwindcss', 'vite'))) return dir;
    }
  }
  return undefined;
}

async function prepareWork(base: string): Promise<void> {
  await fs.rm(path.dirname(WORK), { recursive: true, force: true });
  await fs.mkdir(WORK, { recursive: true });
  for (const name of ['package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json', 'vite.config.ts', 'index.html', 'public']) {
    if (existsSync(path.join(base, name))) await fs.cp(path.join(base, name), path.join(WORK, name), { recursive: true });
  }
  await fs.symlink(path.join(base, 'node_modules'), path.join(WORK, 'node_modules'), 'junction');
}

const ROUTER = `import { createBrowserRouter } from 'react-router';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { Kit } from './pages/Kit';
import { Sections } from './pages/Sections';

export const router = createBrowserRouter([
  { path: '/', element: <Layout />, children: [{ index: true, element: <Home /> }, { path: 'kit', element: <Kit /> }, { path: 'sections', element: <Sections /> }] },
]);
`;

/** A static server for dist/ with the SPA fallback, and /__phone?path=… framing a page at 390 px. */
function serve(dir: string): Promise<{ origin: string; close: () => void }> {
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/__phone') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<!doctype html><body style="margin:0;background:#d9dcd6"><iframe src="${url.searchParams.get('path') ?? '/'}" style="width:390px;height:844px;border:0;display:block"></iframe></body>`);
      return;
    }
    let file = path.join(dir, decodeURIComponent(url.pathname));
    if (!file.startsWith(dir) || !existsSync(file) || url.pathname === '/') file = path.join(dir, 'index.html');
    else if (!path.extname(file)) file = path.join(dir, 'index.html');
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const port = (server.address() as { port: number }).port;
    resolve({ origin: `http://127.0.0.1:${port}`, close: () => server.close() });
  }));
}

/**
 * A picture of one page, through the browser's DevTools pipe (the panel's own BrowserPipe): Edge's one-shot
 * --screenshot mode stopped writing files on 21 Nov, or wrote them before the stylesheet loaded.
 */
async function shoot(browser: string, url: string, file: string, width: number, height: number): Promise<void> {
  let pipe: BrowserPipe | undefined;
  try {
    pipe = await BrowserPipe.open(browser, { width, height });
    const { targetId } = await pipe.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await pipe.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    const send = <T>(method: string, params: Record<string, unknown> = {}) => pipe!.send<T>(method, params, sessionId);
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Page.navigate', { url });
    // The page, its stylesheet and its web fonts.
    await send('Runtime.enable');
    for (let i = 0; i < 40; i++) {
      const ready = await send<{ result?: { value?: boolean } }>('Runtime.evaluate', { expression: "document.readyState === 'complete' && document.fonts.status === 'loaded'", returnByValue: true });
      if (ready.result?.value) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 600));
    const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
    await fs.writeFile(file, Buffer.from(shot.data, 'base64'));
  } catch (error) {
    console.error(`  no picture of ${url}: ${(error as Error).message}`);
  } finally {
    await pipe?.close();
  }
}

interface FamilyResult {
  family: AppFamily;
  name: string;
  description: string;
  built: boolean;
  error?: string;
  desk: boolean;
  landing: boolean;
  scheme?: ReturnType<typeof appDesign>;
  shots: { label: string; file: string }[];
}

async function family(f: AppFamily, browser: string): Promise<FamilyResult> {
  const brief = BRIEFS[f.id] ?? { name: f.name, description: f.fits };
  const result: FamilyResult = { family: f, name: brief.name, description: brief.description, built: false, desk: false, landing: false, shots: [] };
  result.landing = !!landingPlan(brief.name, brief.description, undefined, f.id);
  result.scheme = appDesign(brief.name, brief.description, undefined, f.id);
  result.desk = !!(result.scheme && deskFor(brief.name, brief.description, result.scheme.family.id, brief.request));
  await fs.rm(path.join(WORK, 'src'), { recursive: true, force: true });
  await fs.rm(path.join(WORK, 'dist'), { recursive: true, force: true });
  await writeFiles('react', WORK, brief.name, brief.description, undefined, f.id, 'node', brief.request);
  const components = path.join(WORK, 'src', 'components');
  if (!existsSync(path.join(components, 'desk.tsx'))) await fs.writeFile(path.join(components, 'desk.tsx'), deskKitTsx());
  if (!existsSync(path.join(components, 'sections.tsx'))) await fs.writeFile(path.join(components, 'sections.tsx'), APP_SECTIONS_TSX);
  await fs.copyFile(path.join(HERE, 'kit-gallery', 'Kit.page.tsx'), path.join(WORK, 'src', 'pages', 'Kit.tsx'));
  await fs.copyFile(path.join(HERE, 'kit-gallery', 'Sections.page.tsx'), path.join(WORK, 'src', 'pages', 'Sections.tsx'));
  await fs.writeFile(path.join(WORK, 'src', 'router.tsx'), ROUTER);
  try {
    execSync('npx tsc -b && npx vite build', { cwd: WORK, stdio: 'pipe', timeout: 300_000 });
    result.built = true;
  } catch (error) {
    const out = error as { stdout?: Buffer; stderr?: Buffer };
    result.error = `${out.stdout?.toString() ?? ''}${out.stderr?.toString() ?? ''}`.trim().split('\n').slice(0, 12).join('\n');
    return result;
  }
  const server = await serve(path.join(WORK, 'dist'));
  try {
    const views: [string, string, number, number][] = [
      ['home', '/', 1440, 1000],
      ['kit', '/kit', 1440, 2300],
      ['sections', '/sections', 1440, 3600],
      ['phone', `/__phone?path=${encodeURIComponent('/')}`, 500, 844],
      ['phone-kit', `/__phone?path=${encodeURIComponent('/kit')}`, 500, 844],
    ];
    for (const [label, route, width, height] of views) {
      const file = path.join(SHOTS, `${f.id}-${label}.png`);
      await shoot(browser, `${server.origin}${route}`, file, width, height);
      if (existsSync(file)) result.shots.push({ label, file: `shots/${f.id}-${label}.png` });
    }
  } finally {
    server.close();
  }
  return result;
}

const esc = (text: unknown) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The rows of the set-2 table in new_references/README.md: file, what it is, look, what was worth learning. */
function setTwo(): { file: string; what: string; look: string; learn: string }[] {
  const readme = path.join(REPO, 'docs', 'research', 'new_references', 'README.md');
  if (!existsSync(readme)) return [];
  return readFileSync(readme, 'utf8')
    .split('\n')
    .filter((line) => /^\|\s*\d{2}\s*\|/.test(line))
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .map((cells) => ({ file: cells[2] ?? '', what: cells[3] ?? '', look: cells[4] ?? '', learn: cells[5] ?? '' }));
}

function swatches(colors: Record<string, unknown>): string {
  const keys = ['paper', 'surface', 'ink', 'muted', 'accent', 'accentSoft', 'detail'];
  return keys
    .filter((k) => typeof colors[k] === 'string')
    .map((k) => `<span class="sw"><i style="background:${esc(colors[k])}"></i>${esc(k)} <code>${esc(colors[k])}</code></span>`)
    .join('');
}

function page(results: FamilyResult[]): string {
  const families = results
    .map((r) => {
      const s = r.scheme?.scheme;
      const shot = (label: string) => r.shots.find((x) => x.label === label);
      const img = (label: string, alt: string) => {
        const found = shot(label);
        return found ? `<a href="${found.file}"><img src="${found.file}" alt="${esc(alt)}" loading="lazy"></a>` : '';
      };
      return `<section class="family" id="${esc(r.family.id)}">
  <header><h3>${esc(r.family.name)}</h3><span class="tag">${esc(r.family.id)}${r.desk ? ' · desk frame' : ''}${s ? ` · look: ${esc(s.look)}` : ''}</span></header>
  <p class="fits">For ${esc(r.family.fits)}. Made from the brief “${esc(r.name)}: ${esc(r.description)}”.</p>
  ${s ? `<p class="type">Type: <b>${esc(s.fonts.display)}</b> over <b>${esc(s.fonts.body)}</b> · corners ${esc(s.radius)}px · ${esc(s.density)} spacing · navigation as ${esc(s.nav)}</p><div class="swatches">${swatches(s.colors as unknown as Record<string, unknown>)}</div>` : ''}
  <p class="sig"><b>Its signature:</b> ${esc(r.family.signature.join('; '))}. <b>Never:</b> ${esc(r.family.avoid.join(', '))}.</p>
  ${r.built ? '' : `<pre class="error">Did not build:\n${esc(r.error ?? '')}</pre>`}
  ${r.landing ? '<p class="error">This brief was read as a business site, so the landing starter was made instead of the app.</p>' : ''}
  <div class="row two">${img('home', 'The starter as made')}${img('phone', 'The starter on a phone')}</div>
  <h4>Every kit part, in this family</h4>
  <div class="row two">${img('kit', 'Every kit part')}${img('phone-kit', 'The kit on a phone')}</div>
  <details><summary>The landing sections in this family</summary>${img('sections', 'The landing sections')}</details>
</section>`;
    })
    .join('\n');

  const rel = (...parts: string[]) => parts.map(encodeURIComponent).join('/');
  const set2 = setTwo()
    .map((r) => `<figure><a href="../new_references/${rel(r.file)}.png"><img src="../new_references/${rel(r.file)}.png" alt="${esc(r.what)}" loading="lazy"></a><figcaption><b>${esc(r.what)}</b><span>${esc(r.look)}</span>${esc(r.learn)}</figcaption></figure>`)
    .join('');
  const futureDir = path.join(REPO, 'future-ui-references');
  const set1Files = existsSync(futureDir) ? readdirSync(futureDir).filter((n) => /\.(png|jpe?g|webp)$/i.test(n)) : [];
  const set1Html = set1Files.map((n) => `<figure><a href="../../../future-ui-references/${rel(n)}"><img src="../../../future-ui-references/${rel(n)}" alt="${esc(n)}" loading="lazy"></a><figcaption><b>${esc(n)}</b></figcaption></figure>`).join('');
  const chatgpt = ['dashboard', 'inventory', 'billing', 'pricing']
    .map((p) => `<figure><a href="../design_references/dashboards-2026-11-15/00-chatgpt-1dashgram-${p}.png"><img src="../design_references/dashboards-2026-11-15/00-chatgpt-1dashgram-${p}.png" alt="ChatGPT ${p}" loading="lazy"></a><figcaption><b>ChatGPT · ${p}</b></figcaption></figure>`)
    .join('');
  const recipes = DESIGN_REFERENCES.map(
    (r) => `<tr><td><b>${esc(r.name)}</b><br><span class="muted">${esc(r.id)} → ${esc(r.family)}</span></td><td>${esc(r.fits)}</td><td><span class="sw"><i style="background:${esc(r.palette.page)}"></i></span><span class="sw"><i style="background:${esc(r.palette.surface)}"></i></span><span class="sw"><i style="background:${esc(r.palette.accent)}"></i></span>${r.palette.detail ? `<span class="sw"><i style="background:${esc(r.palette.detail)}"></i></span>` : ''}<br><span class="muted">${esc(r.palette.note ?? '')}</span></td><td>${esc(r.fonts)} · ${esc(r.radius)}px<br>${esc(r.layout)}</td></tr>`,
  ).join('');
  const built = results.filter((r) => r.built).length;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Design kit</title>
<style>
  :root { --bg: #f2f4f0; --card: #fff; --ink: #17201b; --muted: #5d6a62; --line: #d9dfd6; --accent: #1d3b30; --bad: #a8402c; color-scheme: light; }
  @media (prefers-color-scheme: dark) { :root { --bg: #111613; --card: #18201c; --ink: #e7ede8; --muted: #9daba3; --line: #2b3631; --accent: #a9d1bc; --bad: #e79581; color-scheme: dark; } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.55 'Segoe UI', system-ui, sans-serif; }
  main { max-width: 1240px; margin: 0 auto; padding: 28px 16px 72px; display: grid; gap: 36px; }
  h1 { margin: 0; font-size: 30px; } h2 { margin: 0 0 6px; font-size: 22px; } h3 { margin: 0; font-size: 18px; } h4 { margin: 8px 0 0; font-size: 14px; color: var(--muted); font-weight: 600; }
  .lede, .muted, .fits, .type, .sig { color: var(--muted); } .lede { max-width: 80ch; margin: 6px 0 0; }
  nav a { margin-right: 14px; color: var(--accent); }
  .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin-top: 14px; }
  .facts div { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; } .facts b { display: block; font-size: 22px; }
  .family { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 18px 20px; display: grid; gap: 10px; }
  .family header { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: baseline; justify-content: space-between; }
  .tag { font-size: 12px; color: var(--muted); }
  .fits, .type, .sig { margin: 0; font-size: 14px; }
  .swatches { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; }
  .sw { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); } .sw i { width: 18px; height: 18px; border-radius: 6px; border: 1px solid var(--line); display: inline-block; }
  .row { display: grid; gap: 12px; } .row.two { grid-template-columns: minmax(0, 2.6fr) minmax(0, 1fr); align-items: start; }
  @media (max-width: 760px) { .row.two { grid-template-columns: 1fr; } }
  img { width: 100%; height: auto; display: block; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); }
  details summary { cursor: pointer; color: var(--accent); margin: 6px 0; }
  .error { color: var(--bad); white-space: pre-wrap; font-size: 13px; margin: 0; }
  .refs { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap: 14px; }
  figure { margin: 0; background: var(--card); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  figure img { border: 0; border-radius: 0; border-bottom: 1px solid var(--line); }
  figcaption { padding: 10px 12px 12px; font-size: 13px; color: var(--muted); display: grid; gap: 3px; } figcaption b { color: var(--ink); } figcaption span { font-style: italic; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; } td { border-top: 1px solid var(--line); padding: 10px; vertical-align: top; }
  .tablewrap { overflow-x: auto; background: var(--card); border: 1px solid var(--line); border-radius: 12px; }
  .gaps li { margin: 4px 0; }
  code { font-size: 12px; }
</style>
</head>
<body>
<main>
  <header>
    <h1>Design kit</h1>
    <p class="lede">What FreeAgentCoder's design engine builds from, rendered by the code itself: each app family's starter as <code>create_project</code> makes it, every kit part in that family's colours and fonts, and every reference picture the owner sent, with what was learned from it. Generated by <code>packages/core/scripts/kit-gallery.ts</code>; run it again after the kit changes.</p>
    <nav><a href="#families">The families</a><a href="#references">Where it came from</a><a href="#gaps">What is missing</a></nav>
    <div class="facts">
      <div><b>${APP_FAMILIES.length}</b>app families (${built} built here)</div>
      <div><b>4</b>looks: glass, glow, canvas, editorial</div>
      <div><b>${DESIGN_REFERENCES.length}</b>dashboard recipes</div>
      <div><b>25</b>kit parts (ui, widgets, desk)</div>
      <div><b>12</b>landing sections</div>
      <div><b>${setTwo().length + set1Files.length + 4}</b>reference pictures saved</div>
    </div>
  </header>

  <section id="families">
    <h2>The families, as the code makes them</h2>
    <p class="lede">A brief picks a family; the family picks the palette, fonts, radius and frame. A business's back office gets the desk frame.</p>
    ${families}
  </section>

  <section id="references">
    <h2>Where it came from</h2>
    <h3>ChatGPT's 1 Dash Gram desk (15 Nov) → the desk family and the desk frame</h3>
    <div class="refs">${chatgpt}</div>
    <h3 style="margin-top:22px">Ten dashboards (15 Nov) → the recipes in references.ts</h3>
    <p class="muted">Their pictures came inside a chat message and were never saved to disk, so they cannot be shown here; their colours are estimates until they are saved and sampled.</p>
    <div class="tablewrap"><table>${recipes}</table></div>
    <h3 style="margin-top:22px">Set 2: 30 landing pages and dashboards (6 Nov) → the four looks, the landing sections, the dashboard widgets, split sign-in pages</h3>
    <div class="refs">${set2}</div>
    <h3 style="margin-top:22px">Set 1: the first references (October) → the six app families</h3>
    <div class="refs">${set1Html}</div>
  </section>

  <section id="gaps">
    <h2>What is missing</h2>
    <ul class="gaps">
      <li>The ten dashboard pictures of 15 Nov are not on disk. Save them in <code>docs/research/design_references/dashboards-2026-11-15/</code> under the names in its README, then run <code>sample-references.py</code> to replace the estimated colours.</li>
      <li>The glass and glow looks from set 2 still use gradients and glows. The 15 Nov rule is solid colours only, so they are used only when a brief asks for a loud look; whether to make them solid too is the owner's call.</li>
      <li>The kit has no dialog, sheet, select menu, tabs, toast or data table yet: the agent writes those by hand each time. They are next (the 0.7.0 spec).</li>
      <li>The desk frame is the only app frame built from a reference; the other families' apps still start from a landing-style home page.</li>
    </ul>
  </section>
</main>
</body>
</html>
`;
}

async function main(): Promise<void> {
  const at = process.argv.indexOf('--base');
  const base = at > -1 ? path.resolve(process.argv[at + 1]!) : await newestBase();
  const browser = findEdge();
  if (!base) throw new Error('No base project with node_modules found: pass --base <a project create_project made, installed>.');
  if (!browser) throw new Error('No Edge or Chrome to take the screenshots with.');
  console.log(`Base: ${base}`);
  await fs.mkdir(SHOTS, { recursive: true });
  await prepareWork(base);
  const results: FamilyResult[] = [];
  for (const f of APP_FAMILIES) {
    process.stdout.write(`${f.id}… `);
    const r = await family(f, browser);
    console.log(r.built ? `built, ${r.shots.length} pictures${r.desk ? ' (desk)' : ''}${r.landing ? ' (landing!)' : ''}` : `did not build:\n${r.error}`);
    results.push(r);
  }
  const file = path.join(OUT, 'index.html');
  await fs.writeFile(file, page(results), 'utf8');
  console.log(`\nThe page: ${file}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
