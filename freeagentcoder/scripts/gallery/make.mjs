// The Marketplace gallery: one 1920x1200 picture per scene, the brand and the copy on the left, the real panel on the
// right. Live scenes render this build's own panel (dist/webview.js) with sample data, so the pictures always show the
// interface people get; Settings scenes reuse their real captures. Run after `node esbuild.js`:
//   node scripts/gallery/make.mjs            every scene, into media/gallery/
//   node scripts/gallery/make.mjs hero away  only those
// The pictures are public: they are uploaded to the public repository (FreeAgentCoder-Codeloft, media/gallery/),
// which the README loads them from. Never load them from the private codebase.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { glowComposition } from './glow.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ext = path.resolve(here, '..', '..');
const out = path.join(ext, 'media', 'gallery');
const work = mkdtempSync(path.join(tmpdir(), 'fac-gallery-'));
mkdirSync(out, { recursive: true });
for (const file of ['webview.js', 'webview.css']) copyFileSync(path.join(ext, 'dist', file), path.join(work, file));
copyFileSync(path.join(ext, 'dist', 'fonts', 'Switzer-Variable.woff2'), path.join(work, 'Switzer-Variable.woff2'));
for (const file of ['3-crocs-security.png', '4-free-keys.png', '5-learns.png']) copyFileSync(path.join(ext, 'media', 'screenshots', file), path.join(work, file));

const chrome = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => existsSync(p));
if (!chrome) throw new Error('No Chrome or Edge to render with.');

// The brand mark (media/icon.svg) on its orange tile, as the Marketplace icon shows it.
const MARK = '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#fff" fill-rule="evenodd" d="M3 3h13v4H7v9H3zM21 21H8v-4h9V8h4zM10 10h4v4h-4z"/></svg>';

const THEME = `:root { --vscode-font-family: "Segoe UI", system-ui, sans-serif; --vscode-font-size: 13px; --vscode-editor-font-family: Consolas, "Cascadia Mono", monospace; --vscode-foreground: #cccccc; --vscode-editor-background: #1f1f1f; --vscode-sideBar-background: #181818; --vscode-input-background: #313131; --vscode-input-border: #3c3c3c; --vscode-focusBorder: #0078d4; --vscode-button-background: #0078d4; --vscode-button-foreground: #ffffff; --vscode-descriptionForeground: #9d9d9d; --vscode-panel-border: #2b2b2b; --vscode-widget-border: #313131; --vscode-textLink-foreground: #4daafc; --vscode-errorForeground: #f85149; --vscode-testing-iconPassed: #3fb950; --vscode-editorWarning-foreground: #cca700; }
body { margin: 0; background: #181818; color: #cccccc; font-family: "Segoe UI", system-ui, sans-serif; font-size: 13px; overflow: hidden; }`;

const SETTINGS = (extra = {}) => ({
  mode: 'auto-edit', model: 'auto', fyx: true, usableKeys: 3, keys: [], providers: [], routes: [], warnings: [], capacity: [], suggestions: [],
  usage: { today: { inputTokens: 930_000, outputTokens: 270_000 } },
  overview: { promptsLeft: { value: 82, atLeast: true, basis: 'From your keys’ free limits.' }, features: [] },
  about: { version: '0.7.1', built: '', vscode: '1.137.0' },
  ...extra,
});

/** The panel page for a live scene: the real webview bundle, a stand-in for VS Code, and the messages the scene replays. */
function panelPage(settings, messages, after = '') {
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="webview.css"><style>${THEME}</style></head><body><div id="app"></div>
<script>
window.acquireVsCodeApi = () => ({ postMessage() {}, getState() { return undefined; }, setState() {} });
// Settings the scene leaves out read as empty, at any depth, so the panel renders what the scene gives it. Lists are
// left as given: an item's missing note is simply not there.
const forgiving = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.iterator ? function* () {} : k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : forgiving(), apply: () => forgiving() });
const deep = (o) => Array.isArray(o) ? o : new Proxy(o, { get: (t, k) => (k in t ? (t[k] && typeof t[k] === 'object' ? deep(t[k]) : t[k]) : typeof k === 'symbol' ? undefined : forgiving()) });
window.__settings = deep(${JSON.stringify(settings)});
</script>
<script src="webview.js"></script>
<script>
setTimeout(() => {
  for (const data of ${JSON.stringify(messages)}) {
    // A task started a moment ago, so its timers read as they would in VS Code.
    const message = data.type === 'state' ? { ...data, settings: window.__settings } : data.type === 'turnStart' ? { ...data, at: Date.now() - data.ago } : data;
    window.dispatchEvent(new MessageEvent('message', { data: message }));
  }
  ${after}
}, 60);
</script></body></html>`;
}

const t = 't1';
const SCENES = {
  hero: {
    chip: 'Free AI coding agent for VS Code',
    title: 'It plans, edits, runs<br>and <em>tests</em> your code.',
    sub: 'A free alternative to GitHub Copilot, Cursor and Claude Code, running on free Gemini, Groq, NVIDIA or OpenRouter keys.',
    bullets: ['<b>A real agent</b>, not autocomplete: a plan, real file edits, real commands', '<b>Every change shown</b> as a diff you can open or undo', '<b>No subscription.</b> Your first tasks run with no key at all'],
    numbered: true,
    panel: panelPage(SETTINGS(), [
      { type: 'state', running: true, hasWorkspace: true },
      { type: 'turnStart', turnId: t, prompt: 'Add a yearly billing switch to the pricing page', tier: 'deep', tierReason: '', pinned: false, playbooks: ['Web app'], ago: 80_000 },
      { type: 'model', turnId: t, providerLabel: 'Gemini', model: 'gemini-3.8-flash', keyLabel: 'Personal' },
      { type: 'todos', turnId: t, todos: [
        { content: 'Read the pricing page and billing hook', status: 'completed' },
        { content: 'Add the billing switch', status: 'completed' },
        { content: 'Update PricingCard for yearly prices', status: 'in_progress' },
        { content: 'Run the tests and check the page in a browser', status: 'pending' },
      ] },
      { type: 'toolStart', turnId: t, callId: 'c2', tool: 'edit_file', label: 'Edit src/components/PricingCard.tsx' },
      { type: 'toolEnd', turnId: t, callId: 'c2', tool: 'edit_file', label: 'Edit src/components/PricingCard.tsx', ok: true, denied: false, summary: 'edited', diffId: 'd1', display: { type: 'diff', path: 'src/components/PricingCard.tsx', created: false, added: 5, removed: 1, truncated: false, lines: [
        { kind: 'ctx', line: 12, text: 'export function PricingCard({ plan }: Props) {' },
        { kind: 'del', text: '  return <div className="card">{plan.name}</div>;' },
        { kind: 'add', line: 13, text: '  const yearly = useBilling() === "yearly";' },
        { kind: 'add', line: 14, text: '  const price = yearly ? plan.yearly / 12 : plan.monthly;' },
        { kind: 'add', line: 15, text: '  return <article className="card">' },
        { kind: 'add', line: 16, text: '    <h3>{plan.name}</h3> <p>${price.toFixed(0)}/mo</p>' },
        { kind: 'add', line: 17, text: '  </article>;' },
      ] } },
      { type: 'text', turnId: t, delta: 'The cards now show the monthly price either way. Next: the tests.' },
      { type: 'preparing', turnId: t, tool: 'run_command' },
    ]),
  },
  verified: {
    chip: 'Done means checked',
    title: 'Finished only<br>when it <em>works.</em>',
    sub: 'It builds full-stack apps with sign-in and a database, starts them for real, checks every record over the API and uses each page in a browser before it says done.',
    bullets: ['<b>A full-stack app in about 13 minutes</b> in our tests, on a third of a free day', '<b>Sign-in, records and pages</b> checked the way a person uses them', '<b>Undo any task</b> in one click'],
    panel: panelPage(SETTINGS(), [
      { type: 'state', running: false, hasWorkspace: true },
      { type: 'turnStart', turnId: t, prompt: 'Now add a monthly budget: I set a limit for the month, and the expenses page shows what is left.', tier: 'deep', tierReason: '', pinned: false, playbooks: ['Full-stack app'], ago: 365_000 },
      { type: 'toolStart', turnId: t, callId: 'c1', tool: 'check_page', label: 'Check http://localhost:5173/ in a browser' },
      { type: 'toolEnd', turnId: t, callId: 'c1', tool: 'check_page', label: 'Check http://localhost:5173/ in a browser', ok: true, denied: false, summary: 'no errors' },
      { type: 'notice', turnId: t, level: 'info', message: 'Email sign-in: verified. FreeAgentCoder signed up a test account and signed in through the app’s own form; the signed-in page loads with no errors.' },
      { type: 'notice', turnId: t, level: 'info', message: 'Walked /expenses, /budgets in a browser as a person would: signed in, added a record through the form, changed it and saw it changed, with no errors.' },
      { type: 'assistant', turnId: t, content: 'Done: a **monthly budget**, one for each month, and the expenses page shows what is left (500 set, 30 spent, **470 left**).' },
      { type: 'checks', turnId: t, playbooks: ['Full-stack app'], gates: [
        { label: 'Type check', command: 'npm run typecheck', required: true, status: 'passed' },
        { label: 'Production build', command: 'npm run build', required: true, status: 'passed' },
      ], security: [], release: [] },
      { type: 'turnEnd', turnId: t, reason: 'completed', steps: 15, durationMs: 365_000, tokens: 312_000, canUndo: true, preview: { kind: 'url', target: 'http://localhost:5173/', auto: false }, files: [
        { path: 'server/src/models/budget.ts', created: true, added: 24, removed: 0, diffId: 'f1' },
        { path: 'server/src/routes/budgets.ts', created: true, added: 61, removed: 0, diffId: 'f2' },
        { path: 'client/src/pages/Budgets.tsx', created: true, added: 118, removed: 0, diffId: 'f3' },
        { path: 'client/src/pages/Expenses.tsx', created: false, added: 34, removed: 3, diffId: 'f4' },
      ] },
    ]),
  },
  running: {
    chip: 'Always in sight',
    title: 'See what’s running.<br><em>Stop it</em> in one click.',
    sub: 'Every dev server on your computer, with its address and project. Open it, copy its address, stop it, or just ask “any ports open?”',
    bullets: ['<b>Open, copy or Stop</b>, no terminal needed', '<b>Stopped by mistake?</b> One click starts it again', '<b>“Any ports open?”</b> answered at once, with no AI tokens'],
    panel: panelPage(
      SETTINGS({ welcome: { heading: 'Suggested for notes-app', project: { name: 'notes-app', branch: 'main', tech: ['React', 'Vite', 'Node', 'Prisma'] }, items: [
        { id: 'run', label: 'Run notes-app locally', prompt: 'Run the website locally', icon: 'bolt', note: 'Instant · no AI tokens', why: '' },
        { id: 'test', label: 'Test my project and explain any failures', action: 'test', icon: 'shield', why: '' },
        { id: 'fix', label: 'Find and fix bugs in the current code', prompt: 'x', icon: 'spark', why: '' },
      ] } }),
      [
        { type: 'state', running: false, hasWorkspace: true },
        { type: 'servers', servers: [
          { port: 4000, url: 'http://localhost:4000/', pid: 1, project: 'notes-app · server', tool: 'Node (tsx)', ours: true },
          { port: 5173, url: 'http://localhost:5173/', pid: 2, project: 'notes-app · client', tool: 'Vite', ours: true },
        ] },
      ],
    ),
  },
  away: {
    chip: 'Work elsewhere',
    title: 'Step away.<br>It’ll <em>call you.</em>',
    sub: 'Every task starts with a time estimate. When it needs your OK or finishes, your computer tells you, even in another window.',
    bullets: ['<b>A time estimate</b> for every task', '<b>A notification</b> when it needs you or is done', '<b>No endless retrying</b>: past its estimate, it wraps up and says what is left'],
    toast: { title: 'FreeAgentCoder is waiting for your OK', body: '$ npx prisma migrate dev --name google_accounts' },
    panel: panelPage(SETTINGS(), [
      { type: 'state', running: true, hasWorkspace: true },
      { type: 'turnStart', turnId: t, prompt: 'Add Google sign-in to my app', tier: 'deep', tierReason: '', pinned: false, playbooks: ['Full-stack app'], ago: 214_000 },
      { type: 'notice', turnId: t, level: 'info', message: 'Estimate: about 10 to 20 minutes (typical for full-stack builds). You can work in another window: FreeAgentCoder notifies you if it needs you and when it is done.' },
      { type: 'notice', turnId: t, level: 'info', message: 'Method: Authentication' },
      { type: 'model', turnId: t, providerLabel: 'Gemini', model: 'gemini-3.8-flash', keyLabel: 'Personal' },
      { type: 'todos', turnId: t, todos: [
        { content: 'Find the sign-in the app already has', status: 'completed' },
        { content: 'Add the Google button and the token check', status: 'completed' },
        { content: 'Store Google accounts in the database', status: 'in_progress' },
        { content: 'Test sign-in signed in and signed out', status: 'pending' },
      ] },
      { type: 'approval', turnId: t, approval: { id: 'a1', tool: 'run_command', kind: 'exec', label: '$ npx prisma migrate dev --name google_accounts', reason: 'runs a command', command: 'npx prisma migrate dev --name google_accounts', paths: [], outsideProject: false, canRemember: true, dangerous: false } },
    ]),
  },
  'free-keys': {
    chip: 'Free models, your own keys',
    title: 'Four free providers.<br><em>One agent.</em>',
    sub: 'Add free keys from Google Gemini, Groq, NVIDIA NIM or OpenRouter, or your own Claude, OpenAI or Mistral key. It switches when one hits its limit.',
    bullets: ['<b>Keys encrypted</b> in VS Code Secret Storage', '<b>Automatic fallback</b> across providers and models', '<b>One key from each provider</b> is all you need'],
    // Live since 17 Dec: the old capture said "several keys per provider", which the providers' rules do not allow.
    panel: panelPage(
      SETTINGS({
        keys: [
          ['gemini', 'Google Gemini', 'Personal', 'x4Qa', 412_000],
          ['nvidia', 'NVIDIA NIM', 'Work', 'Lm2c', 268_000],
          ['groq', 'Groq', 'Fast', '9TbW', 96_000],
        ].map(([provider, providerLabel, label, last4, tokens], i) => ({
          id: 'k' + i, provider, providerLabel, label, last4, source: 'extension', enabled: true, status: 'active', lastUsedAt: Date.now() - (i + 1) * 1_800_000,
          today: { requests: 40, errors: 0, inputTokens: tokens * 0.8, outputTokens: tokens * 0.2 }, month: { requests: 400, errors: 0 }, window: { requests: 4, errors: 0 },
        })),
        providers: [
          ['gemini', 'Google Gemini', 'https://aistudio.google.com/apikey'],
          ['nvidia', 'NVIDIA NIM', 'https://build.nvidia.com/'],
          ['groq', 'Groq', 'https://console.groq.com/keys'],
          ['openrouter', 'OpenRouter', 'https://openrouter.ai/keys'],
          ['cohere', 'Cohere', 'https://dashboard.cohere.com/api-keys'],
        ].map(([id, label, signupUrl]) => ({ id, label, signupUrl, getKeyUrl: signupUrl, free: true, tag: 'free', models: [], defaultModel: '', note: '' })),
      }),
      [{ type: 'state', running: false, hasWorkspace: true }, { type: 'showSettings', section: 'keys' }],
    ),
  },
  'crocs-security': {
    chip: 'CROCS Security by FreeAgentCoder',
    title: 'Your code. Your keys.<br><em>Your control.</em>',
    sub: 'Chats stay on your computer, keys stay in your OS keychain, and secrets are masked before anything reaches a model.',
    bullets: ['<b>Local-first:</b> no account, no server keeping your work', '<b>Secrets hidden</b> from the model: keys, tokens, passwords', '<b>Sharing is optional</b>, off unless you choose it'],
    // Live since 17 Dec, so it wears the same window as the rest.
    panel: panelPage(SETTINGS(), [{ type: 'state', running: false, hasWorkspace: true }, { type: 'crocs' }]),
  },
  learns: {
    chip: 'Gets better with every task',
    title: 'Correct it once.<br>It <em>remembers.</em>',
    sub: 'Your corrections become short lessons, simple chores run instantly with no AI model at all, and the home screen follows what you do most.',
    bullets: ['<b>Lessons you can see</b> and forget with one click', '<b>Instant chores</b>: git, zip and dev servers with no AI tokens', '<b>Week-by-week</b> proof that tasks go better'],
    // Live since 17 Dec: the old capture showed the icon-only Settings menu and sharing switched on, while the security
    // card says sharing is off unless you choose it.
    panel: panelPage(
      SETTINGS({
        overview: {
          promptsLeft: { value: 82, atLeast: true, basis: 'From your keys’ free limits.' },
          features: [{ id: 'learning', label: 'Learn from my tasks', description: 'Saves a short lesson when you correct its work, and lets Fyx repeat simple chores it saw done. Everything stays on this computer.', on: true }],
          lessons: [
            { id: 'l1', text: 'Buttons use the shop’s own green (#1f7a4d), never the default blue.', scope: 'project', source: 'correction', createdAt: Date.now() - 2 * 3_600_000, project: 'jewellery-desk' },
            { id: 'l2', text: 'Show prices in rupees with Indian commas, like ₹1,25,000.', scope: 'global', source: 'user', createdAt: Date.now() - 26 * 3_600_000 },
          ],
          learning: {
            sharing: 'off',
            shortcuts: [
              { prompt: 'start the server', command: 'npm run dev', uses: 6, learnedAt: Date.now() - 50 * 3_600_000 },
              { prompt: 'push my changes', command: 'git push', uses: 4, learnedAt: Date.now() - 74 * 3_600_000 },
            ],
            fyxTasks30d: 23,
            tokensSaved30d: 412_000,
            weeks: [
              { label: 'This week', tasks: 9, completed: 9, corrections: 1, avgTokens: 88_000, fyxTasks: 6 },
              { label: 'Last week', tasks: 11, completed: 9, corrections: 3, avgTokens: 140_000, fyxTasks: 4 },
              { label: '2 weeks ago', tasks: 6, completed: 4, corrections: 2, avgTokens: 260_000, fyxTasks: 1 },
            ],
          },
        },
      }),
      [{ type: 'state', running: false, hasWorkspace: true }, { type: 'showSettings', section: 'learning' }],
    ),
  },
  'get-started': {
    chip: 'Up and running in a minute',
    title: 'Install. Open.<br><em>Ask.</em>',
    sub: 'Click Install, open FreeAgentCoder from the left bar, and describe what to build or fix. The free trial covers your first tasks.',
    bullets: ['<b>Install</b> from the Marketplace', '<b>Open</b> the FreeAgentCoder icon in the left bar', '<b>Ask</b>: “build a portfolio”, “fix this error”'],
    numbered: true,
    footer: 'Works on Windows, macOS and Linux · VS Code 1.137+',
    panel: panelPage(SETTINGS({ welcome: { heading: 'What would you like to make?', project: { name: 'my-first-app', branch: '', tech: [] }, items: [
      { id: 'portfolio', label: 'Create a portfolio website for me', prompt: 'x', icon: 'spark', note: 'designed start', why: '' },
      { id: 'fullstack', label: 'Build a full-stack app with sign-in and a database', prompt: 'x', icon: 'spark', note: 'set up in one step', why: '' },
      { id: 'landing', label: 'Make a landing page for my business', prompt: 'x', icon: 'spark', why: '' },
      { id: 'deck', label: 'Make a presentation on a topic', prompt: 'x', icon: 'spark', why: '' },
      { id: 'screenshot', label: 'Turn a screenshot into a working page', prompt: 'x', icon: 'spark', why: '' },
      { id: 'game', label: 'Build a small browser game', prompt: 'x', icon: 'spark', why: '' },
    ] } }), [{ type: 'state', running: false, hasWorkspace: true }]),
  },
  // Last: the marketing short, as a looping picture. The Marketplace page drops <video>, and GitHub only offers an mp4
  // for download, so an animated GIF is the one form that plays in both.
  tour: {
    chip: 'The 28-second tour',
    title: 'See it all<br>in <em>28 seconds.</em>',
    sub: 'One task from the first plan to tests that pass, then the free keys it runs on and the privacy that comes with them.',
    bullets: ['<b>Plans</b> the task and <b>edits</b> real files', '<b>Runs your tests</b> and says done only when they pass', '<b>Free keys</b>, and your code stays on your computer'],
    video: path.resolve(ext, '..', 'marketing', 'shorts', 'free-ai-coding-agent-short-1-071.mp4'),
  },
};

// Where the short plays on its card: 9:16, centred where the other cards have their window.
const SLOT = { left: 1146, top: 88, width: 576, height: 1024, radius: 28 };

const PANEL_SCALE = 1.35;
function composition(id, scene) {
  const badge = (i) => (scene.numbered ? String(i + 1) : '✓');
  const right = scene.video
    ? `<div class="bezel"></div>`
    : scene.capture
    ? `<div class="frame capture" style="background-image:url('${scene.capture}')"></div>`
    : `<div class="frame"><div class="titlebar"><i></i><i></i><i></i><span>FreeAgentCoder — Visual Studio Code</span></div><div class="body"><div class="activity"><b></b><b></b><b></b><b class="on"></b></div><div class="viewport"><iframe src="${id}-panel.html" scrolling="no"></iframe></div></div></div>`;
  const toast = scene.toast
    ? `<div class="toast"><div class="toast-app"><span class="ps">&gt;_</span> Windows PowerShell</div><div class="toast-title">${scene.toast.title}</div><div class="toast-body">${scene.toast.body}</div></div>`
    : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html, body { margin: 0; width: 1920px; height: 1200px; overflow: hidden; }
body { background: radial-gradient(1100px 760px at 78% 32%, rgba(217,119,87,0.11), transparent 62%), radial-gradient(900px 640px at 8% 104%, rgba(217,119,87,0.08), transparent 60%), #121212; color: #f3eee9; font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; position: relative; }
.left { position: absolute; left: 96px; top: 0; bottom: 0; width: 880px; display: flex; flex-direction: column; justify-content: center; }
.brand { display: flex; align-items: center; gap: 16px; font-size: 30px; font-weight: 500; color: #ece5df; }
.tile { width: 46px; height: 46px; border-radius: 10px; background: #d97757; display: grid; place-items: center; }
.chip { align-self: flex-start; margin-top: 46px; padding: 9px 20px; border: 1.5px solid rgba(217,119,87,0.75); border-radius: 999px; color: #e8825c; font-size: 24px; font-weight: 600; }
h1 { margin: 34px 0 0; font-size: 90px; line-height: 1.04; font-weight: 700; letter-spacing: -2px; color: #f4efea; }
h1 em { font-style: normal; color: #e8825c; }
.sub { margin: 30px 0 0; font-size: 33px; line-height: 1.42; color: #c8bfb7; }
ul { list-style: none; margin: 40px 0 0; padding: 0; display: grid; gap: 20px; }
li { display: flex; align-items: center; gap: 18px; font-size: 29px; color: #ded6cf; }
li b { color: #fff; font-weight: 700; }
.badge { flex: none; width: 38px; height: 38px; border-radius: 8px; background: rgba(217,119,87,0.17); color: #e8825c; display: grid; place-items: center; font-size: 21px; font-weight: 700; }
.foot { margin-top: 46px; font-size: 22px; color: #8c847d; }
.frame { position: absolute; left: 1045px; top: 85px; width: 778px; height: 1030px; border-radius: 14px; overflow: hidden; background: #181818; border: 1px solid #2d2d2d; box-shadow: 0 30px 80px rgba(0,0,0,0.55); }
.frame.capture { background-repeat: no-repeat; background-position: -1045px -85px; border: 0; }
.bezel { position: absolute; left: ${SLOT.left - 6}px; top: ${SLOT.top - 6}px; width: ${SLOT.width + 12}px; height: ${SLOT.height + 12}px; border-radius: ${SLOT.radius + 6}px; background: #0b0b0b; border: 1px solid #2d2d2d; box-sizing: border-box; box-shadow: 0 30px 80px rgba(0,0,0,0.55); }
.titlebar { height: 50px; display: flex; align-items: center; gap: 9px; padding: 0 22px; background: #1d1d1d; border-bottom: 1px solid #2a2a2a; }
.titlebar i { width: 13px; height: 13px; border-radius: 50%; background: #3b3b3b; }
.titlebar span { margin-left: 22px; color: #bdb5ae; font-size: 18px; }
.body { display: flex; height: 980px; }
.activity { width: 66px; flex: none; display: flex; flex-direction: column; align-items: center; gap: 22px; padding-top: 22px; background: #1b1b1b; border-right: 1px solid #262626; }
.activity b { width: 31px; height: 31px; border-radius: 7px; background: #3a3a3a; }
.activity b.on { background: #d97757; }
.viewport { width: 712px; height: 980px; overflow: hidden; }
iframe { width: ${712 / PANEL_SCALE}px; height: ${980 / PANEL_SCALE}px; border: 0; transform: scale(${PANEL_SCALE}); transform-origin: 0 0; }
.toast { position: absolute; right: 64px; bottom: 56px; width: 470px; padding: 18px 22px; border-radius: 10px; background: #2b2b2b; border: 1px solid #3a3a3a; box-shadow: 0 18px 50px rgba(0,0,0,0.6); font-family: "Segoe UI", system-ui, sans-serif; }
.toast-app { display: flex; align-items: center; gap: 8px; color: #b9b1aa; font-size: 15px; }
.ps { width: 18px; height: 18px; border-radius: 3px; background: #2671be; color: #fff; display: grid; place-items: center; font: 700 10px Consolas, monospace; }
.toast-title { margin-top: 10px; color: #fff; font-size: 19px; font-weight: 600; }
.toast-body { margin-top: 4px; color: #cfc8c1; font-size: 16px; font-family: Consolas, monospace; }
</style></head><body>
<div class="left">
  <div class="brand"><div class="tile">${MARK}</div>FreeAgentCoder</div>
  <div class="chip">${scene.chip}</div>
  <h1>${scene.title}</h1>
  <p class="sub">${scene.sub}</p>
  <ul>${scene.bullets.map((b, i) => `<li><span class="badge">${badge(i)}</span><span>${b}</span></li>`).join('')}</ul>
  <div class="foot">${scene.footer ?? 'Free · Private: keys and chats stay on your device · No subscription'}</div>
</div>
${right}
${toast}
</body></html>`;
}

function shoot(html, name, size) {
  const page = path.join(work, `${name}.html`);
  writeFileSync(page, html);
  const png = path.join(work, `${name}.png`);
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--allow-file-access-from-files', `--window-size=${size}`, '--virtual-time-budget=4000', `--screenshot=${png}`, `file:///${page.replace(/\\/g, '/')}`], { stdio: 'ignore' });
  return png;
}

/**
 * The card with the short playing in its slot, half size at 12 frames a second so it stays a few megabytes. Three
 * passes (the card as a video, its palette, the GIF), each with an end: a palette taken in the same pass as the GIF
 * holds every frame in memory.
 */
function tourGif(id, scene) {
  if (!existsSync(scene.video)) throw new Error(`The short is not at ${scene.video}.`);
  const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
  const seconds = String(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', scene.video]).toString().trim()));
  const background = shoot(compose(id, scene), id, '1920,1200');
  const mask = shoot(`<!doctype html><html><body style="margin:0;background:#000"><div style="width:${SLOT.width}px;height:${SLOT.height}px;border-radius:${SLOT.radius}px;background:#fff"></div></body></html>`, `${id}-mask`, `${SLOT.width},${SLOT.height}`);
  const card = path.join(work, `${id}.mkv`);
  ffmpeg('-loop', '1', '-framerate', '12', '-t', seconds, '-i', background, '-i', scene.video, '-loop', '1', '-framerate', '12', '-t', seconds, '-i', mask, '-filter_complex', [
    `[1:v]fps=12,scale=${SLOT.width}:${SLOT.height}:flags=lanczos,format=rgba[v]`,
    `[2:v]format=gray[m]`,
    `[v][m]alphamerge[clip]`,
    `[0:v][clip]overlay=${SLOT.left}:${SLOT.top}:shortest=1,scale=960:600:flags=lanczos`,
  ].join(';'), '-an', '-c:v', 'ffv1', card);
  const palette = path.join(work, `${id}-palette.png`);
  ffmpeg('-i', card, '-vf', 'palettegen=max_colors=200:stats_mode=diff', palette);
  const gif = path.join(into, `${id}.gif`);
  ffmpeg('-i', card, '-i', palette, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle', '-loop', '0', gif);
  return gif;
}

// The launch-poster look (glow.mjs, the owner's pick, 17 Dec) unless --look classic; --out <folder>: somewhere other
// than media/gallery, for a demo.
const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
const look = flag('--look');
const into = flag('--out') ?? out;
mkdirSync(into, { recursive: true });
const compose = (id, scene) => (look === 'classic' ? composition(id, scene) : glowComposition(id, scene, { MARK, PANEL_SCALE, SLOT }));
const only = argv;
for (const [id, scene] of Object.entries(SCENES)) {
  if (only.length && !only.includes(id)) continue;
  if (scene.video) {
    console.log(path.basename(tourGif(id, scene)));
    continue;
  }
  if (scene.panel) writeFileSync(path.join(work, `${id}-panel.html`), scene.panel);
  copyFileSync(shoot(compose(id, scene), id, '1920,1200'), path.join(into, `${id}.png`));
  console.log(`${id}.png`);
}
