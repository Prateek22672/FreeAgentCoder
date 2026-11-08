// The Marketplace intro: a ~21-second GIF of VS Code on a desktop, this build's own panel doing one task live (the
// prompt typed and sent, the plan, the edit landing in the editor, the tests passing, done), with the camera zooming
// to each moment the way a screen recording is edited. Recorded frame by frame through Chrome's DevTools protocol:
// each frame applies the scene's messages up to its moment, measures where the moment is on screen, moves the
// camera and the pointer, then is captured, so every frame is exact. Run after `node esbuild.js`:
//   node scripts/gallery/intro.mjs        → media/gallery/intro.gif
// Like the gallery, the picture is public: it is uploaded to the public repository (FreeAgentCoder-Codeloft,
// media/gallery/), which the README loads it from. The wallpaper is our own, drawn here.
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

const FPS = 10;
const SECONDS = 21;
const OUT_WIDTH = 960;
const PROMPT = 'Add a yearly billing switch to the pricing page';
const t = 't1';

const todos = (done, doing) =>
  ['Read the pricing page and billing hook', 'Add the billing switch', 'Show yearly prices on each card', 'Run the tests'].map((content, i) => ({
    content,
    status: i < done ? 'completed' : i === doing ? 'in_progress' : 'pending',
  }));

// The task, as the extension sends it, at the second each message arrives.
const EDITED_AT = 9.0;
const TIMELINE = [
  [3.6, { type: 'state', running: true, hasWorkspace: true }],
  [3.6, { type: 'turnStart', turnId: t, prompt: PROMPT, tier: 'deep', tierReason: '', pinned: false, playbooks: ['Web app'], ago: 0 }],
  [4.2, { type: 'notice', turnId: t, level: 'info', message: 'Estimate: about 3 to 6 minutes. You can work in another window: FreeAgentCoder tells you when it is done.' }],
  [4.8, { type: 'model', turnId: t, providerLabel: 'Gemini', model: 'gemini-3.8-flash', keyLabel: 'Personal' }],
  [5.4, { type: 'todos', turnId: t, todos: todos(0, 0) }],
  [6.4, { type: 'toolStart', turnId: t, callId: 'c1', tool: 'read_file', label: 'Read src/pages/Pricing.tsx' }],
  [7.0, { type: 'toolEnd', turnId: t, callId: 'c1', tool: 'read_file', label: 'Read src/pages/Pricing.tsx (84 lines)', ok: true, denied: false, summary: '84 lines' }],
  [7.4, { type: 'todos', turnId: t, todos: todos(1, 1) }],
  [8.0, { type: 'toolStart', turnId: t, callId: 'c2', tool: 'edit_file', label: 'Edit src/components/PricingCard.tsx' }],
  [EDITED_AT, { type: 'toolEnd', turnId: t, callId: 'c2', tool: 'edit_file', label: 'Edit src/components/PricingCard.tsx', ok: true, denied: false, summary: 'edited', diffId: 'd1', display: { type: 'diff', path: 'src/components/PricingCard.tsx', created: false, added: 5, removed: 1, truncated: false, lines: [
    { kind: 'ctx', line: 12, text: 'export function PricingCard({ plan }: Props) {' },
    { kind: 'del', text: '  return <div className="card">{plan.name}</div>;' },
    { kind: 'add', line: 13, text: '  const yearly = useBilling() === "yearly";' },
    { kind: 'add', line: 14, text: '  const price = yearly ? plan.yearly / 12 : plan.monthly;' },
    { kind: 'add', line: 15, text: '  return <article className="card">' },
    { kind: 'add', line: 16, text: '    <h3>{plan.name}</h3> <p>${price.toFixed(0)}/mo</p>' },
    { kind: 'add', line: 17, text: '  </article>;' },
  ] } }],
  [10.2, { type: 'todos', turnId: t, todos: todos(2, 2) }],
  [10.6, { type: 'text', turnId: t, delta: 'The cards now show the monthly price either way. Next: the tests.' }],
  [12.0, { type: 'todos', turnId: t, todos: todos(3, 3) }],
  [12.2, { type: 'toolStart', turnId: t, callId: 'c3', tool: 'run_command', label: '$ npm test' }],
  [14.4, { type: 'toolEnd', turnId: t, callId: 'c3', tool: 'run_command', label: '$ npm test', ok: true, denied: false, summary: 'exit 0', display: { type: 'command', command: 'npm test', output: '✓ 12 tests passed', exitCode: 0 } }],
  [15.0, { type: 'checks', turnId: t, playbooks: ['Web app'], gates: [
    { label: 'Type check', command: 'npm run typecheck', required: true, status: 'passed' },
    { label: 'Tests', command: 'npm test', required: true, status: 'passed' },
  ], security: [], release: [] }],
  [15.6, { type: 'todos', turnId: t, todos: todos(4, -1) }],
  [15.6, { type: 'assistant', turnId: t, content: 'Done: the pricing page has a **monthly / yearly** switch, and each card shows the price for the choice. The 12 tests pass.' }],
  [16.2, { type: 'state', running: false, hasWorkspace: true }],
  [16.2, { type: 'turnEnd', turnId: t, reason: 'completed', steps: 9, durationMs: 214_000, tokens: 96_000, canUndo: true, files: [
    { path: 'src/components/PricingCard.tsx', created: false, added: 5, removed: 1, diffId: 'f1' },
    { path: 'src/components/BillingSwitch.tsx', created: true, added: 31, removed: 0, diffId: 'f2' },
    { path: 'src/pages/Pricing.tsx', created: false, added: 4, removed: 1, diffId: 'f3' },
  ] }],
];

// Where the camera goes: from each moment on it eases to its target (a part of the panel, the editor, or the whole
// screen) and holds there until the next.
const CAMERA = [
  { at: 0, target: 'all', zoom: 1 },
  { at: 0.9, target: 'panel:.composer', zoom: 2.1 },
  { at: 4.6, target: 'panel:.card.plan', zoom: 1.9 },
  { at: 7.8, target: 'editor', zoom: 1.55 },
  { at: 11.0, target: 'all', zoom: 1 },
  { at: 12.4, target: 'panel:command', zoom: 2.1 },
  { at: 15.1, target: 'panel:checks', zoom: 1.8 },
  { at: 16.6, target: 'panel:.turn-end', zoom: 1.7 },
  { at: 19.2, target: 'all', zoom: 1 },
];
const MOVE = 0.9;

const SETTINGS = {
  mode: 'auto', model: 'auto', fyx: true, usableKeys: 4, keys: [], providers: [], routes: [], warnings: [], capacity: [], suggestions: [],
  usage: { today: { inputTokens: 230_000, outputTokens: 60_000 } },
  overview: { promptsLeft: { value: 82, atLeast: true, basis: 'From your keys’ free limits.' }, features: [] },
  welcome: {
    heading: 'For pricing-site, the way you work',
    project: { name: 'pricing-site', branch: 'main', tech: ['React', 'Vite', 'TypeScript'] },
    items: [
      { id: 'run', label: 'Run pricing-site locally', prompt: 'Run the website locally', icon: 'bolt', note: 'Instant · no AI tokens', why: '' },
      { id: 'test', label: 'Test my project and explain any failures', action: 'test', icon: 'shield', why: '' },
      { id: 'fix', label: 'Find and fix bugs in the current code', prompt: 'x', icon: 'spark', why: '' },
    ],
    recent: [],
  },
};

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
    const typed = prompt.slice(0, Math.max(0, Math.round(((s - 1.2) / 2.0) * prompt.length)));
    if (s >= 1.2 && input.value !== typed) {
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
};
// Where a part of the panel is now, in the panel's own pixels: a selector, or the command row, or the quality report.
window.__rect = (what) => {
  const last = (list) => list[list.length - 1];
  const el =
    what === 'command' ? last([...document.querySelectorAll('.tool-row')].filter((row) => row.textContent.includes('npm test'))) :
    what === 'checks' ? document.querySelector('.checks-note')?.parentElement :
    last([...document.querySelectorAll(what)]);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const top = Math.max(0, r.top), bottom = Math.min(window.innerHeight, r.bottom);
  return bottom > top ? { x: r.left, y: top, w: r.width, h: bottom - top } : null;
};
</script></body></html>`;
writeFileSync(path.join(work, 'panel.html'), panel);

// The screen: our own wallpaper, and VS Code on it. Sizes in the screen's pixels (1920 x 1200).
const WIN = { left: 140, top: 86, width: 1640, height: 1028 };
const TITLE = 44;
const ACTIVITY = 54;
const SIDE = 600;
const PANEL_SCALE = 1.2;
const STATUS = 26;
const PANEL_AT = { x: WIN.left + ACTIVITY, y: WIN.top + TITLE };
const PANEL_HEIGHT = WIN.height - TITLE - STATUS;
const EDITOR = { x: WIN.left + ACTIVITY + SIDE, y: WIN.top + TITLE, w: WIN.width - ACTIVITY - SIDE, h: PANEL_HEIGHT };

const kw = (s) => `<i class="k">${s}</i>`;
const st = (s) => `<i class="s">${s}</i>`;
const tg = (s) => `<i class="t">${s}</i>`;
const fn = (s) => `<i class="f">${s}</i>`;
const cm = (s) => `<i class="c">${s}</i>`;
const before = [
  `${kw('import')} { useBilling } ${kw('from')} ${st("'../hooks/useBilling'")};`,
  `${kw('import')} ${kw('type')} { Plan } ${kw('from')} ${st("'../types'")};`,
  ``,
  `${kw('type')} Props = { plan: Plan };`,
  ``,
  `${cm('/** One plan on the pricing page. */')}`,
  `${kw('export function')} ${fn('PricingCard')}({ plan }: Props) {`,
];
const oldBody = [`  ${kw('return')} &lt;${tg('div')} className=${st('"card"')}&gt;{plan.name}&lt;/${tg('div')}&gt;;`, `}`];
const newBody = [
  `  ${kw('const')} yearly = ${fn('useBilling')}() === ${st('"yearly"')};`,
  `  ${kw('const')} price = yearly ? plan.yearly / 12 : plan.monthly;`,
  `  ${kw('return')} &lt;${tg('article')} className=${st('"card"')}&gt;`,
  `    &lt;${tg('h3')}&gt;{plan.name}&lt;/${tg('h3')}&gt; &lt;${tg('p')}&gt;\${price.${fn('toFixed')}(0)}/mo&lt;/${tg('p')}&gt;`,
  `  &lt;/${tg('article')}&gt;;`,
  `}`,
];
const code = (lines, added = new Set()) => lines.map((l, i) => `<div class="ln${added.has(i) ? ' add' : ''}"><b>${i + 6}</b><span>${l || '&nbsp;'}</span></div>`).join('');
const codeBefore = code([...before, ...oldBody]);
const codeAfter = code([...before, ...newBody], new Set([7, 8, 9, 10, 11]));

const MARK = '<svg viewBox="0 0 16 16" width="15" height="15"><path fill="currentColor" fill-rule="evenodd" d="M2 2h9v3H5v6H2zM14 14H5v-3h6V5h3zM7 7h2v2H7z"/></svg>';
const POINTER = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 2l15 11.5-6.6 1 3.7 7.3-3 1.5-3.7-7.4L4 21z" fill="#fff" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/></svg>';

// Our own wallpaper, drawn once into a picture: as a blurred, grained SVG it was redrawn on every move of the camera
// and each frame took seconds.
const WALL = `<svg class="wall" viewBox="0 0 1920 1200" preserveAspectRatio="none">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a1430"/><stop offset="0.5" stop-color="#5a1f2e"/><stop offset="1" stop-color="#1a1024"/></linearGradient>
    <linearGradient id="b1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff9a5c"/><stop offset="0.55" stop-color="#d97757"/><stop offset="1" stop-color="#8e2f4f"/></linearGradient>
    <linearGradient id="b2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffd2a6"/><stop offset="1" stop-color="#f08a5d"/></linearGradient>
    <linearGradient id="b3" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6b2a5e"/><stop offset="1" stop-color="#2d1a4a"/></linearGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="38"/></filter>
  </defs>
  <rect width="1920" height="1200" fill="url(#sky)"/>
  <g filter="url(#soft)">
    <path d="M-200 820 C 300 560, 700 980, 1180 700 S 1900 420, 2200 640 L 2200 1400 L -200 1400 Z" fill="url(#b3)" opacity="0.95"/>
    <path d="M-200 600 C 260 420, 640 760, 1100 560 S 1800 260, 2200 420 L 2200 760 C 1760 620, 1380 900, 980 860 S 240 760, -200 900 Z" fill="url(#b1)" opacity="0.9"/>
    <path d="M-200 470 C 320 340, 700 560, 1120 430 S 1760 220, 2200 300 L 2200 420 C 1800 360, 1360 560, 1000 600 S 300 520, -200 640 Z" fill="url(#b2)" opacity="0.7"/>
    <ellipse cx="1500" cy="180" rx="520" ry="200" fill="#ff9a5c" opacity="0.25"/>
  </g>
</svg>`;
writeFileSync(path.join(work, 'wall.html'), `<!doctype html><html><body style="margin:0;width:1920px;height:1200px;overflow:hidden">${WALL.replace('class="wall"', 'style="display:block;width:1920px;height:1200px"')}</body></html>`);
execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1920,1200', `--user-data-dir=${path.join(work, 'wall-profile')}`, `--screenshot=${path.join(work, 'wall.png')}`, `file:///${path.join(work, 'wall.html').replace(/\\/g, '/')}`], { stdio: 'ignore' });

const screen = `<!doctype html><html><head><meta charset="utf-8"><style>
html, body { margin: 0; width: 1920px; height: 1200px; overflow: hidden; background: #160d12; }
#scene { position: absolute; inset: 0; width: 1920px; height: 1200px; transform-origin: 0 0; will-change: transform; }
.wall { position: absolute; inset: 0; width: 1920px; height: 1200px; }
.win { position: absolute; left: ${WIN.left}px; top: ${WIN.top}px; width: ${WIN.width}px; height: ${WIN.height}px; border-radius: 14px; overflow: hidden; background: #181818; border: 1px solid rgba(255,255,255,0.09); box-shadow: 0 40px 120px rgba(0,0,0,0.6), 0 8px 30px rgba(0,0,0,0.4); font-family: "Segoe UI", system-ui, sans-serif; }
.title { height: ${TITLE}px; display: flex; align-items: center; padding: 0 18px; gap: 9px; background: #1f1f1f; border-bottom: 1px solid #2b2b2b; }
.title i { width: 13px; height: 13px; border-radius: 50%; }
.title i:nth-child(1) { background: #ff5f57; } .title i:nth-child(2) { background: #febc2e; } .title i:nth-child(3) { background: #28c840; }
.search { margin: 0 auto; width: 520px; height: 26px; border-radius: 7px; background: #2a2a2a; border: 1px solid #353535; color: #9d9d9d; font-size: 14px; display: grid; place-items: center; }
.body { position: absolute; top: ${TITLE}px; left: 0; right: 0; bottom: ${STATUS}px; display: flex; }
.activity { width: ${ACTIVITY}px; flex: none; background: #1b1b1b; border-right: 1px solid #262626; display: flex; flex-direction: column; align-items: center; gap: 20px; padding-top: 16px; }
.activity b { width: 26px; height: 26px; border-radius: 6px; background: #3a3a3a; }
.activity b.on { background: #d97757; color: #fff; display: grid; place-items: center; }
.side { width: ${SIDE}px; flex: none; overflow: hidden; border-right: 1px solid #262626; }
.side iframe { width: ${SIDE / PANEL_SCALE}px; height: ${PANEL_HEIGHT / PANEL_SCALE}px; border: 0; transform: scale(${PANEL_SCALE}); transform-origin: 0 0; }
.editor { flex: 1; display: flex; flex-direction: column; background: #1e1e1e; min-width: 0; }
.tabs { height: 38px; display: flex; background: #1b1b1b; border-bottom: 1px solid #262626; }
.tab { padding: 0 18px; display: flex; align-items: center; gap: 8px; color: #8f8f8f; font-size: 14px; border-right: 1px solid #262626; }
.tab.on { background: #1e1e1e; color: #e6e6e6; border-top: 2px solid #d97757; }
.tab .dot { width: 8px; height: 8px; border-radius: 50%; background: #e6e6e6; opacity: 0.75; }
.crumbs { height: 26px; padding: 0 20px; display: flex; align-items: center; color: #8a8a8a; font-size: 13px; }
.code { padding: 10px 0; font: 17px/1.75 Consolas, "Cascadia Mono", monospace; color: #d4d4d4; }
.ln { display: flex; padding-right: 20px; }
.ln b { width: 64px; flex: none; text-align: right; padding-right: 22px; color: #5a5a5a; font-weight: 400; }
.ln span { white-space: pre; }
.ln.add { background: rgba(46, 160, 67, 0.16); box-shadow: inset 3px 0 0 #2ea043; }
.ln.add b { color: #8fbf9a; }
i { font-style: normal; }
.k { color: #c586c0; } .s { color: #ce9178; } .t { color: #4ec9b0; } .f { color: #dcdcaa; } .c { color: #6a9955; }
.status { position: absolute; left: 0; right: 0; bottom: 0; height: ${STATUS}px; display: flex; align-items: center; gap: 22px; padding: 0 14px; background: #1b1b1b; border-top: 1px solid #262626; color: #9d9d9d; font-size: 13px; }
.status .mark { color: #d97757; display: inline-flex; align-items: center; gap: 6px; }
#pointer { position: absolute; left: 0; top: 0; width: 34px; height: 34px; filter: drop-shadow(0 3px 6px rgba(0,0,0,0.45)); transform-origin: 4px 2px; }
#click { position: absolute; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; border: 3px solid rgba(255,255,255,0.85); opacity: 0; }
</style></head><body><div id="scene">
<img class="wall" src="wall.png" alt="">
<div class="win">
  <div class="title"><i></i><i></i><i></i><div class="search">⌕  pricing-site</div></div>
  <div class="body">
    <div class="activity"><b></b><b></b><b></b><b></b><b class="on">${MARK}</b></div>
    <div class="side"><iframe src="panel.html"></iframe></div>
    <div class="editor">
      <div class="tabs"><div class="tab on">PricingCard.tsx <span class="dot" id="dirty" hidden></span></div><div class="tab">Pricing.tsx</div><div class="tab">useBilling.ts</div></div>
      <div class="crumbs">src › components › PricingCard.tsx</div>
      <div class="code" id="code">${codeBefore}</div>
    </div>
  </div>
  <div class="status"><span>⎇ main</span><span>⊗ 0  ⚠ 0</span><span class="mark" id="state">${MARK} FreeAgentCoder</span></div>
</div>
<div id="click"></div>
<div id="pointer">${POINTER}</div>
</div>
<script>
const CAMERA = ${JSON.stringify(CAMERA)};
const MOVE = ${MOVE};
const PANEL_AT = ${JSON.stringify(PANEL_AT)};
const PANEL_SCALE = ${PANEL_SCALE};
const SIDE = ${SIDE};
const PANEL_HEIGHT = ${PANEL_HEIGHT};
const EDITOR = ${JSON.stringify(EDITOR)};
const EDITED_AT = ${EDITED_AT};
const codeAfter = ${JSON.stringify(codeAfter)};
const frame = () => document.querySelector('iframe').contentWindow;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const lerp = (a, b, k) => a + (b - a) * k;

// The rectangle a camera stop looks at, on the screen.
function area(stop) {
  if (stop.target === 'all') return { x: 0, y: 0, w: 1920, h: 1200 };
  if (stop.target === 'editor') return { x: EDITOR.x, y: EDITOR.y + 40, w: EDITOR.w, h: 560 };
  const r = frame().__rect(stop.target.slice(6));
  if (!r) return { x: PANEL_AT.x, y: PANEL_AT.y, w: SIDE, h: PANEL_HEIGHT };
  return { x: PANEL_AT.x + r.x * PANEL_SCALE, y: PANEL_AT.y + r.y * PANEL_SCALE, w: r.w * PANEL_SCALE, h: r.h * PANEL_SCALE };
}
// The camera for a stop: that rectangle's centre in the middle, at its zoom, never past the screen's edges.
function camera(stop) {
  const a = area(stop);
  const z = stop.zoom;
  const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
  const tx = Math.min(0, Math.max(1920 - 1920 * z, 960 - z * cx));
  const ty = Math.min(0, Math.max(1200 - 1200 * z, 600 - z * cy));
  return { z, tx, ty };
}
// The pointer: across to the box, typing there, over to Send and a click, then aside.
function pointerAt(s) {
  const doc = frame().document;
  const box = doc.querySelector('.composer')?.getBoundingClientRect();
  const send = doc.querySelector('.send-btn')?.getBoundingClientRect();
  const onBox = box ? { x: PANEL_AT.x + (box.left + box.width * 0.55) * PANEL_SCALE, y: PANEL_AT.y + (box.top + 24) * PANEL_SCALE } : { x: 500, y: 900 };
  const onSend = send ? { x: PANEL_AT.x + (send.left + send.width / 2) * PANEL_SCALE, y: PANEL_AT.y + (send.top + send.height / 2) * PANEL_SCALE } : onBox;
  const rest = { x: 1500, y: 860 };
  const path = [[0, { x: 1300, y: 720 }], [1.0, onBox], [3.0, onBox], [3.4, onSend], [4.0, onSend], [5.0, rest], [21, rest]];
  let i = 0;
  while (i < path.length - 2 && path[i + 1][0] <= s) i++;
  const [t0, p0] = path[i], [t1, p1] = path[i + 1];
  const k = ease(Math.min(1, Math.max(0, (s - t0) / Math.max(0.001, t1 - t0))));
  return { x: lerp(p0.x, p1.x, k), y: lerp(p0.y, p1.y, k) };
}

let edited = false;
window.__seek = (s) => {
  frame().__seek(s);
  if (!edited && s >= EDITED_AT) {
    edited = true;
    document.getElementById('code').innerHTML = codeAfter;
    document.getElementById('dirty').hidden = false;
  }
  document.getElementById('state').lastChild.textContent = s >= 3.6 && s < 16.2 ? ' FreeAgentCoder: working…' : s >= 16.2 ? ' FreeAgentCoder: done, tests pass' : ' FreeAgentCoder';
  let i = 0;
  while (i < CAMERA.length - 1 && CAMERA[i + 1].at <= s) i++;
  const now = camera(CAMERA[i]);
  const was = i > 0 ? camera(CAMERA[i - 1]) : now;
  const k = ease(Math.min(1, (s - CAMERA[i].at) / MOVE));
  const z = lerp(was.z, now.z, k), tx = lerp(was.tx, now.tx, k), ty = lerp(was.ty, now.ty, k);
  document.getElementById('scene').style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + z + ')';
  const p = pointerAt(s);
  const pointer = document.getElementById('pointer');
  pointer.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)' + (s >= 3.45 && s < 3.6 ? ' scale(0.88)' : '');
  const click = document.getElementById('click');
  const since = s - 3.45;
  click.style.left = p.x + 'px';
  click.style.top = p.y + 'px';
  click.style.opacity = since >= 0 && since < 0.5 ? String(1 - since / 0.5) : '0';
  click.style.transform = 'scale(' + (0.4 + Math.max(0, since) * 1.6) + ')';
};
</script>
</body></html>`;
writeFileSync(path.join(work, 'screen.html'), screen);

// Chrome under the DevTools protocol: one page, the screen.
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
await call('Page.navigate', { url: `file:///${path.join(work, 'screen.html').replace(/\\/g, '/')}` });
for (let i = 0; i < 100 && !events.includes('Page.loadEventFired'); i++) await wait(100);
await wait(800);

const frames = path.join(work, 'frames');
mkdirSync(frames);
const count = SECONDS * FPS;
for (let f = 0; f < count; f++) {
  const result = await call('Runtime.evaluate', { expression: `window.__seek(${(f / FPS).toFixed(2)})`, exceptionDetails: true });
  if (result.exceptionDetails) throw new Error(`Frame ${f}: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`);
  await wait(40);
  const { data } = await call('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(frames, `f${String(f).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
}
ws.close();
browser.kill();

// One palette for the whole clip, then the GIF at ${OUT_WIDTH} wide: sharp text in the zooms, a few megabytes.
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
const palette = path.join(work, 'palette.png');
const scale = `scale=${OUT_WIDTH}:-2:flags=lanczos`;
const input = ['-framerate', String(FPS), '-i', path.join(frames, 'f%04d.png')];
ffmpeg(...input, '-vf', `${scale},palettegen=max_colors=160:stats_mode=diff`, palette);
const gif = path.join(out, 'intro.gif');
ffmpeg(...input, '-i', palette, '-lavfi', `${scale}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, '-loop', '0', gif);
// The same as a video, sharp and small, for where video plays (YouTube, X, Reddit, GitHub); the Marketplace drops it.
const mp4 = path.join(out, 'intro.mp4');
ffmpeg(...input, '-vf', 'scale=1920:1200:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', '-r', String(FPS), mp4);
if (process.env.KEEP_FRAMES) console.log(frames);
else try { rmSync(work, { recursive: true, force: true }); } catch {}
console.log(gif);
console.log(mp4);
