/**
 * The browser extension starter: a Chrome / Edge extension in Manifest V3 that loads as it is (no build), and a check
 * that catches what keeps extensions from loading or passing review. Models asked for an extension write the
 * Manifest V2 they learned (background.scripts, browser_action, a persistent page), which Chrome no longer loads, put
 * scripts inline (the extension's security policy blocks them), load a library from a CDN (remote code is not
 * allowed in V3), or ask for every site at install when a click on the page would do.
 *
 * The starter asks for little: storage, and activeTab with scripting, so it runs on a page only when the person
 * clicks it there. A popup runs content.js on the open tab and shows what it found; options keeps a setting in
 * chrome.storage; the service worker sets defaults on install.
 */

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** The name and description as the manifest takes them: Chrome refuses a name over 75 characters or a description over 132. */
function manifest(name: string, description: string): string {
  return json({
    manifest_version: 3,
    name: name.slice(0, 75) || 'My extension',
    description: (description || 'A browser extension.').slice(0, 132),
    version: '0.1.0',
    action: { default_title: name.slice(0, 75) || 'My extension', default_popup: 'popup/popup.html' },
    background: { service_worker: 'background.js', type: 'module' },
    options_page: 'options/options.html',
    permissions: ['storage', 'activeTab', 'scripting'],
  });
}

const BACKGROUND = `// The service worker: it starts when something needs it and stops when idle, so it keeps nothing in variables
// between events. Keep state in chrome.storage instead.
chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await chrome.storage.sync.get('settings');
  if (!settings) await chrome.storage.sync.set({ settings: { highlight: true } });
});

// Messages from the popup or a content script. Return true to answer later (after an await).
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'ping') {
    sendResponse({ ok: true, at: Date.now() });
  }
  return false;
});
`;

const CONTENT = `// Runs in the page the person clicked the extension on (popup.js injects it with chrome.scripting), with the
// page's DOM but not its scripts. The value of the last line is what the popup receives.
(() => {
  const text = document.body?.innerText ?? '';
  const words = text.split(/\\s+/).filter(Boolean).length;
  const headings = [...document.querySelectorAll('h1, h2')].slice(0, 5).map((h) => h.textContent.trim()).filter(Boolean);
  return { title: document.title, words, headings };
})();
`;

const POPUP_HTML = (name: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(name)}</title>
    <link rel="stylesheet" href="popup.css" />
  </head>
  <body>
    <main>
      <h1>${escapeHtml(name)}</h1>
      <p class="muted" id="status">Click to read the page you are on.</p>
      <button id="run" type="button">Run on this page</button>
      <dl id="result" hidden>
        <dt>Title</dt><dd id="title"></dd>
        <dt>Words</dt><dd id="words"></dd>
        <dt>Headings</dt><dd><ul id="headings"></ul></dd>
      </dl>
      <a href="#" id="options">Options</a>
    </main>
    <!-- Scripts only from files: an extension page runs no inline script. -->
    <script src="popup.js" type="module"></script>
  </body>
</html>
`;

const POPUP_CSS = `:root { color-scheme: light dark; --accent: #d97757; font: 14px/1.45 system-ui, sans-serif; }
body { margin: 0; width: 320px; }
main { display: grid; gap: 10px; padding: 16px; }
h1 { margin: 0; font-size: 16px; }
.muted { margin: 0; opacity: .7; }
button { padding: 8px 12px; border: 0; border-radius: 8px; background: var(--accent); color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
button:disabled { opacity: .6; cursor: default; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; margin: 0; }
dt { opacity: .7; }
dd { margin: 0; overflow-wrap: anywhere; }
ul { margin: 0; padding-left: 16px; }
a { color: var(--accent); font-size: 12px; }
`;

const POPUP_JS = `// The popup: it opens when the toolbar button is clicked and closes when it loses focus, so it starts fresh each time.
const status = document.getElementById('status');
const run = document.getElementById('run');

run.addEventListener('click', async () => {
  run.disabled = true;
  status.textContent = 'Reading the page…';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // chrome:// pages, the Web Store and the browser's own pages cannot be scripted.
    if (!tab?.id || !/^https?:/.test(tab.url ?? '')) throw new Error('Open a web page first: this one cannot be read.');
    const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    show(injection?.result);
    status.textContent = 'Done.';
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  } finally {
    run.disabled = false;
  }
});

function show(found) {
  if (!found) return;
  document.getElementById('title').textContent = found.title || '(no title)';
  document.getElementById('words').textContent = String(found.words);
  const list = document.getElementById('headings');
  list.replaceChildren(...found.headings.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  document.getElementById('result').hidden = false;
}

document.getElementById('options').addEventListener('click', (event) => {
  event.preventDefault();
  chrome.runtime.openOptionsPage();
});
`;

const OPTIONS_HTML = (name: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(name)} options</title>
    <link rel="stylesheet" href="../popup/popup.css" />
  </head>
  <body>
    <main>
      <h1>${escapeHtml(name)} options</h1>
      <label><input type="checkbox" id="highlight" /> Highlight what it finds</label>
      <p class="muted" id="saved" hidden>Saved.</p>
    </main>
    <script src="options.js" type="module"></script>
  </body>
</html>
`;

const OPTIONS_JS = `// Settings live in chrome.storage.sync, so they follow the person to their other browsers.
const box = document.getElementById('highlight');
const saved = document.getElementById('saved');

const { settings } = await chrome.storage.sync.get('settings');
box.checked = settings?.highlight ?? true;

box.addEventListener('change', async () => {
  const current = (await chrome.storage.sync.get('settings')).settings ?? {};
  await chrome.storage.sync.set({ settings: { ...current, highlight: box.checked } });
  saved.hidden = false;
  setTimeout(() => (saved.hidden = true), 1200);
});
`;

const README = (name: string, description: string) => `# ${name}

${description || 'A browser extension.'}

## Try it

1. Open \`chrome://extensions\` (or \`edge://extensions\`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.
3. Open any web page, click the extension's button in the toolbar (pin it from the puzzle-piece menu), then **Run on this page**.

After a change, click the reload arrow on the extension's card and reopen the popup.

## Check it

\`npm run check\` finds what keeps an extension from loading or passing review: Manifest V2 keys, files the manifest names that are missing, scripts loaded from the web or written inline, and \`eval\`.

## Before publishing

Add icons (16, 32, 48 and 128 px PNGs under \`icons/\`, listed in \`manifest.json\` under \`icons\` and \`action.default_icon\`), and ask only for the permissions it uses.
`;

const PACKAGE = (name: string) =>
  json({ name, version: '0.1.0', private: true, type: 'module', scripts: { check: 'node scripts/check.mjs' } });

/** The check a model's change must pass, as the project's own command: it reads the folder, needs no packages. */
const CHECK = `// Checks the extension the way Chrome and the Web Store will: run with npm run check.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const warnings = [];
let manifest;
try {
  manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
} catch (error) {
  console.error('manifest.json is missing or is not valid JSON: ' + error.message);
  process.exit(1);
}

if (manifest.manifest_version !== 3) problems.push('manifest_version must be 3: Chrome no longer loads Manifest V2 extensions.');
for (const key of ['browser_action', 'page_action']) {
  if (manifest[key]) problems.push(key + ' is Manifest V2: use "action" instead.');
}
const background = manifest.background ?? {};
if (background.scripts || background.page) problems.push('background.scripts and background.page are Manifest V2: use background.service_worker with one file.');
if (background.persistent !== undefined) problems.push('background.persistent is Manifest V2: a service worker is never persistent; keep state in chrome.storage.');
if (!manifest.name) problems.push('manifest.json needs a name.');
if ((manifest.name ?? '').length > 75) problems.push('The name is over 75 characters, which Chrome refuses.');
if ((manifest.description ?? '').length > 132) problems.push('The description is over 132 characters, which Chrome refuses.');
if (!/^\\d+(\\.\\d+){0,3}$/.test(manifest.version ?? '')) problems.push('version must be one to four numbers with dots, such as 0.1.0.');

// Every file the manifest names must be there.
const named = [
  background.service_worker,
  manifest.action?.default_popup,
  manifest.options_page,
  manifest.options_ui?.page,
  manifest.side_panel?.default_path,
  ...Object.values(manifest.icons ?? {}),
  ...(typeof manifest.action?.default_icon === 'string' ? [manifest.action.default_icon] : Object.values(manifest.action?.default_icon ?? {})),
  ...(manifest.content_scripts ?? []).flatMap((c) => [...(c.js ?? []), ...(c.css ?? [])]),
  ...(manifest.web_accessible_resources ?? []).flatMap((w) => (w.resources ?? []).filter((r) => !r.includes('*'))),
].filter(Boolean);
for (const file of named) {
  if (!existsSync(join(root, file))) problems.push('manifest.json names ' + file + ', which is not in the folder.');
}
const permissions = [...(manifest.permissions ?? []), ...(manifest.host_permissions ?? [])];
if (permissions.includes('<all_urls>') || permissions.some((p) => /^\\*:\\/\\/\\*\\/\\*$|^https?:\\/\\/\\*\\/\\*$/.test(p))) {
  warnings.push('It asks for every site. If it acts on the page the person clicks it on, activeTab with scripting needs no such permission, and review is quicker.');
}

// Extension pages run no inline script and no code from the web (Manifest V3's security policy).
const files = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (name === 'node_modules' || name.startsWith('.')) return [];
  return statSync(path).isDirectory() ? files(path) : [path];
});
for (const file of files(root)) {
  const shown = relative(root, file).replace(/\\\\/g, '/');
  if (shown.startsWith('scripts/')) continue;
  const text = /\\.(html|js|mjs)$/.test(file) ? readFileSync(file, 'utf8') : '';
  if (file.endsWith('.html')) {
    if (/<script\\b(?![^>]*\\bsrc=)[^>]*>\\s*\\S/i.test(text)) problems.push(shown + ' has an inline <script>: extension pages block it. Move the code into a .js file and load it with <script src>.');
    if (/<script\\b[^>]*\\bsrc=["']https?:/i.test(text)) problems.push(shown + ' loads a script from the web: Manifest V3 allows no remote code. Download the library into the folder instead.');
    if (/\\son[a-z]+=["']/i.test(text)) problems.push(shown + ' has an inline event handler (onclick=…): extension pages block it. Add the listener in its .js file.');
  }
  if (/\\.(js|mjs)$/.test(file) && /\\beval\\s*\\(|new\\s+Function\\s*\\(/.test(text)) problems.push(shown + ' uses eval or new Function, which the extension policy blocks.');
  if (/\\.(js|mjs)$/.test(file) && /\\bimport\\s*\\(\\s*["']https?:|\\bfrom\\s+["']https?:/.test(text)) problems.push(shown + ' imports code from the web: Manifest V3 allows no remote code.');
}

for (const warning of warnings) console.log('Warning: ' + warning);
if (problems.length) {
  console.error(problems.length + ' problem' + (problems.length === 1 ? '' : 's') + ':');
  for (const problem of problems) console.error('- ' + problem);
  process.exit(1);
}
console.log('The extension checks out: Manifest V3, every file it names is there, no inline or remote code.');
`;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

export function extensionFiles(name: string, description: string, packageName: string): Record<string, string> {
  return {
    'manifest.json': manifest(name, description),
    'background.js': BACKGROUND,
    'content.js': CONTENT,
    'popup/popup.html': POPUP_HTML(name),
    'popup/popup.css': POPUP_CSS,
    'popup/popup.js': POPUP_JS,
    'options/options.html': OPTIONS_HTML(name),
    'options/options.js': OPTIONS_JS,
    'scripts/check.mjs': CHECK,
    'package.json': PACKAGE(packageName),
    'README.md': README(name, description),
  };
}

/** What the model is told once the extension is set up. */
export function extensionNextSteps(folder: string): string {
  const cd = folder === '.' ? '' : `${folder}/`;
  return [
    `Ready in ${folder}: a Chrome / Edge extension in Manifest V3 that loads as it is (no build, no packages): ${cd}manifest.json, background.js (the service worker), popup/ (popup.html, popup.js, popup.css), options/ and content.js, which popup.js runs on the open tab with chrome.scripting and whose last expression is what the popup receives.`,
    'Keep to Manifest V3: background.service_worker (never background.scripts, a persistent page or browser_action), every script in its own file loaded with <script src> (extension pages block inline scripts and onclick=…), no code from a CDN (download a library into the folder), no eval. The service worker stops when idle: keep state in chrome.storage, not in variables.',
    'Ask for the least it needs: activeTab with scripting acts on the page the person clicks it on, with no permission prompt at install. Only if it must run on pages by itself, add content_scripts with the narrowest "matches" (and host_permissions for the sites it fetches), and say why in your answer.',
    `Then: npm run check in ${folder} (it finds Manifest V2 keys, missing files, inline or remote code), and tell the user how to load it: chrome://extensions, Developer mode, Load unpacked, this folder. A page the extension changes can be tested with check_page on a local copy of such a page; the popup itself only runs inside the browser.`,
  ].join('\n');
}
