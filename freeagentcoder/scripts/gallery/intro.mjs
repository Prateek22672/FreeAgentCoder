// The Marketplace intro: a ~20-second GIF of this build's own panel doing one task live, from the prompt being typed
// to tests that pass, beside the steps it is on. Recorded frame by frame through Chrome's DevTools protocol (each
// frame applies the scene's messages up to its moment, then is captured), so every frame is exact. Run after
// `node esbuild.js`:
//   node scripts/gallery/intro.mjs        → media/gallery/intro.gif
// Like the gallery, the picture is public: it is uploaded to the public repository (FreeAgentCoder-Codeloft,
// media/gallery/), which the README loads it from.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, '..', '..');
const out = path.join(ext, 'media', 'gallery');
const work = mkdtempSync(path.join(tmpdir(), 'fac-intro-'));
mkdirSync(out, { recursive: true });
for (const file of ['webview.js', 'webview.css']) copyFileSync(path.join(ext, 'dist', file), path.join(work, file));
const chrome = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => existsSync(p));
if (!chrome) throw new Error('No Chrome to record with.');
// The panel's stand-in for VS Code's theme, shared with the gallery.
const THEME = /const THEME = `([\s\S]*?)`;/.exec(readFileSync(path.join(here, 'make.mjs'), 'utf8'))[1];
const MARK = '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#fff" fill-rule="evenodd" d="M3 3h13v4H7v9H3zM21 21H8v-4h9V8h4zM10 10h4v4h-4z"/></svg>';

const FPS = 10;
const SECONDS = 21;
const PROMPT = 'Add a yearly billing switch to the pricing page';
const t = 't1';

// The steps on the left, each lit from its moment (seconds) on.
const STEPS = [
  { at: 0, text: '<b>Ask</b> in plain words' },
  { at: 3.6, text: '<b>It plans</b> the task' },
  { at: 6.2, text: '<b>Real edits</b>, shown as diffs' },
  { at: 12, text: '<b>Runs your tests</b> until they pass' },
  { at: 15.8, text: '<b>Done</b> means checked' },
];

const todos = (done, doing) =>
  ['Read the pricing page and billing hook', 'Add the billing switch', 'Show yearly prices on each card', 'Run the tests'].map((content, i) => ({
    content,
    status: i < done ? 'completed' : i === doing ? 'in_progress' : 'pending',
  }));

// The task, as the extension sends it, at the second each message arrives.
const TIMELINE = [
  [3.6, { type: 'state', running: true, hasWorkspace: true }],
  [3.6, { type: 'turnStart', turnId: t, prompt: PROMPT, tier: 'deep', tierReason: '', pinned: false, playbooks: ['Web app'], ago: 0 }],
  [4.2, { type: 'notice', turnId: t, level: 'info', message: 'Estimate: about 3 to 6 minutes. You can work in another window: FreeAgentCoder tells you when it is done.' }],
  [4.8, { type: 'model', turnId: t, providerLabel: 'Gemini', model: 'gemini-3.8-flash', keyLabel: 'Personal' }],
  [5.4, { type: 'todos', turnId: t, todos: todos(0, 0) }],
  [6.2, { type: 'toolStart', turnId: t, callId: 'c1', tool: 'read_file', label: 'Read src/pages/Pricing.tsx' }],
  [6.8, { type: 'toolEnd', turnId: t, callId: 'c1', tool: 'read_file', label: 'Read src/pages/Pricing.tsx (84 lines)', ok: true, denied: false, summary: '84 lines' }],
  [7.4, { type: 'todos', turnId: t, todos: todos(1, 1) }],
  [8.0, { type: 'toolStart', turnId: t, callId: 'c2', tool: 'edit_file', label: 'Edit src/components/PricingCard.tsx' }],
  [9.0, { type: 'toolEnd', turnId: t, callId: 'c2', tool: 'edit_file', label: 'Edit src/components/PricingCard.tsx', ok: true, denied: false, summary: 'edited', diffId: 'd1', display: { type: 'diff', path: 'src/components/PricingCard.tsx', created: false, added: 5, removed: 1, truncated: false, lines: [
    { kind: 'ctx', line: 12, text: 'export function PricingCard({ plan }: Props) {' },
    { kind: 'del', text: '  return <div className="card">{plan.name}</div>;' },
    { kind: 'add', line: 13, text: '  const yearly = useBilling() === "yearly";' },
    { kind: 'add', line: 14, text: '  const price = yearly ? plan.yearly / 12 : plan.monthly;' },
    { kind: 'add', line: 15, text: '  return <article className="card">' },
    { kind: 'add', line: 16, text: '    <h3>{plan.name}</h3> <p>${price.toFixed(0)}/mo</p>' },
    { kind: 'add', line: 17, text: '  </article>;' },
  ] } }],
  [10.0, { type: 'todos', turnId: t, todos: todos(2, 2) }],
  [10.4, { type: 'text', turnId: t, delta: 'The cards now show the monthly price either way. Next: the tests.' }],
  [12.0, { type: 'todos', turnId: t, todos: todos(3, 3) }],
  [12.2, { type: 'toolStart', turnId: t, callId: 'c3', tool: 'run_command', label: '$ npm test' }],
  [14.6, { type: 'toolEnd', turnId: t, callId: 'c3', tool: 'run_command', label: '$ npm test', ok: true, denied: false, summary: 'exit 0', display: { type: 'command', command: 'npm test', output: '✓ 12 tests passed', exitCode: 0 } }],
  [15.2, { type: 'checks', turnId: t, playbooks: ['Web app'], gates: [
    { label: 'Type check', command: 'npm run typecheck', required: true, status: 'passed' },
    { label: 'Tests', command: 'npm test', required: true, status: 'passed' },
  ], security: [], release: [] }],
  [15.8, { type: 'todos', turnId: t, todos: todos(4, -1) }],
  [15.8, { type: 'assistant', turnId: t, content: 'Done: the pricing page has a **monthly / yearly** switch, and each card shows the price for the choice. The 12 tests pass.' }],
  [16.4, { type: 'state', running: false, hasWorkspace: true }],
  [16.4, { type: 'turnEnd', turnId: t, reason: 'completed', steps: 9, durationMs: 214_000, tokens: 96_000, canUndo: true, files: [
    { path: 'src/components/PricingCard.tsx', created: false, added: 5, removed: 1, diffId: 'f1' },
    { path: 'src/components/BillingSwitch.tsx', created: true, added: 31, removed: 0, diffId: 'f2' },
    { path: 'src/pages/Pricing.tsx', created: false, added: 4, removed: 1, diffId: 'f3' },
  ] }],
];

const SETTINGS = {
  mode: 'auto', model: 'auto', fyx: true, usableKeys: 4, keys: [], providers: [], routes: [], warnings: [], capacity: [], suggestions: [],
  usage: { today: { inputTokens: 230_000, outputTokens: 60_000 } },
  overview: { promptsLeft: { value: 82, atLeast: true, basis: 'From your keys’ free limits.' }, features: [] },
  welcome: {
    heading: 'For pricing-site, the way you work',
    project: { name: 'pricing-site', branch: 'main', tech: ['React', 'Vite', 'TypeScript'] },
    items: [
      { id: 'run', label: 'Run pricing-site locally', prompt: 'Run the website locally', icon: 'bolt', note: 'Fyx, 0 tokens', why: '' },
      { id: 'test', label: 'Test my project and explain any failures', action: 'test', icon: 'shield', why: '' },
      { id: 'fix', label: 'Find and fix bugs in the current code', prompt: 'x', icon: 'spark', why: '' },
    ],
    recent: [],
  },
};

const PANEL_SCALE = 1.35;
const panel = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="webview.css"><style>${THEME}</style></head><body><div id="app"></div>
<script>
window.acquireVsCodeApi = () => ({ postMessage() {}, getState() { return undefined; }, setState() {} });
const forgiving = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : forgiving(), apply: () => forgiving() });
const deep = (o) => Array.isArray(o) ? o : new Proxy(o, { get: (t, k) => (k in t ? (t[k] && typeof t[k] === 'object' ? deep(t[k]) : t[k]) : typeof k === 'symbol' ? undefined : forgiving()) });
window.__settings = deep(${JSON.stringify(SETTINGS)});
</script>
<script src="webview.js"></script>
<script>
const timeline = ${JSON.stringify(TIMELINE)};
const prompt = ${JSON.stringify(PROMPT)};
let sent = 0;
let started = false;
// Applies everything up to second s: the prompt typed in, then the task's messages in order.
window.__seek = (s) => {
  if (!started) {
    started = true;
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'state', running: false, hasWorkspace: true, settings: window.__settings } }));
  }
  const input = document.querySelector('.composer-input');
  if (input && s < 3.6) {
    const typed = prompt.slice(0, Math.max(0, Math.round(((s - 0.8) / 2.4) * prompt.length)));
    if (s >= 0.8 && input.value !== typed) {
      input.focus();
      input.value = typed;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  if (input && s >= 3.6 && input.value) {
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.blur();
  }
  while (sent < timeline.length && timeline[sent][0] <= s) {
    const data = timeline[sent][1];
    window.dispatchEvent(new MessageEvent('message', { data: data.type === 'state' ? { ...data, settings: window.__settings } : data.type === 'turnStart' ? { ...data, at: Date.now() - 1000 } : data }));
    sent++;
  }
  const feed = document.querySelector('.transcript');
  if (feed) feed.scrollTop = feed.scrollHeight;
};
</script></body></html>`;
writeFileSync(path.join(work, 'panel.html'), panel);

const card = `<!doctype html><html><head><meta charset="utf-8"><style>
html, body { margin: 0; width: 1920px; height: 1200px; overflow: hidden; }
body { background: radial-gradient(1100px 760px at 78% 32%, rgba(217,119,87,0.11), transparent 62%), radial-gradient(900px 640px at 8% 104%, rgba(217,119,87,0.08), transparent 60%), #121212; color: #f3eee9; font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; }
.left { position: absolute; left: 96px; top: 0; bottom: 0; width: 880px; display: flex; flex-direction: column; justify-content: center; }
.brand { display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 500; color: #ece5df; }
.tile { width: 46px; height: 46px; border-radius: 10px; background: #d97757; display: grid; place-items: center; }
h1 { margin: 40px 0 0; font-size: 84px; line-height: 1.04; font-weight: 700; letter-spacing: -2px; color: #f4efea; }
h1 em { font-style: normal; color: #e8825c; }
ol { list-style: none; margin: 52px 0 0; padding: 0; display: grid; gap: 22px; }
li { display: flex; align-items: center; gap: 18px; font-size: 31px; color: #6f6862; transition: none; }
li b { font-weight: 700; }
li .badge { flex: none; width: 40px; height: 40px; border-radius: 8px; border: 1.5px solid #3a3532; color: #6f6862; display: grid; place-items: center; font-size: 21px; font-weight: 700; }
li.on { color: #f3eee9; }
li.on .badge { border-color: #d97757; background: #d97757; color: #fff; }
li.done { color: #b9b0a8; }
li.done .badge { border-color: rgba(217,119,87,0.6); color: #e8825c; }
.foot { margin-top: 52px; font-size: 22px; color: #8c847d; }
.frame { position: absolute; left: 1045px; top: 85px; width: 778px; height: 1030px; border-radius: 14px; overflow: hidden; background: #181818; border: 1px solid #2d2d2d; box-shadow: 0 30px 80px rgba(0,0,0,0.55); }
.titlebar { height: 50px; display: flex; align-items: center; gap: 9px; padding: 0 22px; background: #1d1d1d; border-bottom: 1px solid #2a2a2a; }
.titlebar i { width: 13px; height: 13px; border-radius: 50%; background: #3b3b3b; }
.titlebar span { margin-left: 22px; color: #bdb5ae; font-size: 18px; }
.body { display: flex; height: 980px; }
.activity { width: 66px; flex: none; display: flex; flex-direction: column; align-items: center; gap: 22px; padding-top: 22px; background: #1b1b1b; border-right: 1px solid #262626; }
.activity b { width: 31px; height: 31px; border-radius: 7px; background: #3a3a3a; }
.activity b.on { background: #d97757; }
.viewport { width: 712px; height: 980px; overflow: hidden; }
iframe { width: ${712 / PANEL_SCALE}px; height: ${980 / PANEL_SCALE}px; border: 0; transform: scale(${PANEL_SCALE}); transform-origin: 0 0; }
</style></head><body>
<div class="left">
  <div class="brand"><div class="tile">${MARK}</div>FreeAgentCoder</div>
  <h1>A free AI agent<br>that <em>finishes</em> the job.</h1>
  <ol>${STEPS.map((s, i) => `<li data-at="${s.at}"><span class="badge">${i + 1}</span><span>${s.text}</span></li>`).join('')}</ol>
  <div class="foot">Free · Open source (MIT) · On your own free keys</div>
</div>
<div class="frame"><div class="titlebar"><i></i><i></i><i></i><span>FreeAgentCoder — Visual Studio Code</span></div><div class="body"><div class="activity"><b></b><b></b><b></b><b class="on"></b></div><div class="viewport"><iframe src="panel.html"></iframe></div></div></div>
<script>
window.__seek = (s) => {
  const items = [...document.querySelectorAll('li')];
  const at = items.map((li) => Number(li.dataset.at));
  const current = at.filter((a) => a <= s).length - 1;
  items.forEach((li, i) => { li.className = i === current ? 'on' : i < current ? 'done' : ''; });
  document.querySelector('iframe').contentWindow.__seek(s);
};
</script>
</body></html>`;
writeFileSync(path.join(work, 'card.html'), card);

// Chrome under the DevTools protocol: one page, the card, sized like the gallery's pictures.
const port = 9333 + Math.floor(Math.random() * 400);
const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--disable-web-security', `--user-data-dir=${path.join(work, 'profile')}`, `--remote-debugging-port=${port}`, '--window-size=1920,1200', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await wait(200);
  target = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((list) => list.find((x) => x.type === 'page')).catch(() => undefined);
}
if (!target) throw new Error('Chrome did not start.');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
const events = [];
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method) events.push(msg.method);
});
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  pending.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
  ws.send(JSON.stringify({ id: n, method, params }));
});
await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1200, deviceScaleFactor: 1, mobile: false });
await call('Page.navigate', { url: `file:///${path.join(work, 'card.html').replace(/\\/g, '/')}` });
for (let i = 0; i < 100 && !events.includes('Page.loadEventFired'); i++) await wait(100);
await wait(800);

const frames = path.join(work, 'frames');
mkdirSync(frames);
const count = SECONDS * FPS;
for (let f = 0; f < count; f++) {
  await call('Runtime.evaluate', { expression: `window.__seek(${(f / FPS).toFixed(2)})` });
  await wait(40);
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(frames, `f${String(f).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
}
ws.close();
browser.kill();

// Half size at 10 frames a second, one palette for the whole clip: a few megabytes, crisp text.
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
const palette = path.join(work, 'palette.png');
const input = ['-framerate', String(FPS), '-i', path.join(frames, 'f%04d.png')];
ffmpeg(...input, '-vf', 'scale=960:600:flags=lanczos,palettegen=max_colors=192:stats_mode=diff', palette);
const gif = path.join(out, 'intro.gif');
ffmpeg(...input, '-i', palette, '-lavfi', 'scale=960:600:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', '0', gif);
try { rmSync(work, { recursive: true, force: true }); } catch {}
console.log(gif);
