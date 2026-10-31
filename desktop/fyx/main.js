'use strict';

/**
 * Fyx on the desktop. A small card slides in at the top right when the laptop opens (sign-in, waking from sleep,
 * unlocking after a while): what was finished since yesterday, a task left paused, projects with uncommitted work,
 * and the person's to-dos, with "Anything to add?" to type or speak into. Ctrl+Alt+Space opens it as a bar from
 * anywhere. Work goes to FreeAgentCoder in VS Code through a vscode:// link carrying a secret only this app and the
 * extension know; everything else stays on this computer.
 */

const { app, BrowserWindow, Menu, Notification, Tray, desktopCapturer, globalShortcut, ipcMain, nativeImage, powerMonitor, safeStorage, screen, session, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildToday, settleAgentTodos } = require('./lib/today');
const { dueAt, messages, offlinePlan, parsePlan } = require('./lib/brain');
const { findApp } = require('./lib/apps');
const { readSharedKeys } = require('./lib/keys');
const { version: VERSION } = require('./package.json');

const DIR = path.join(os.homedir(), '.freeagentcoder');
const FILES = { today: path.join(DIR, 'today.json'), todos: path.join(DIR, 'todos.json'), settings: path.join(DIR, 'desktop.json'), key: path.join(DIR, 'link.key'), shots: path.join(DIR, 'shots') };
const EXTENSION = 'PrateekKoratala.freeagentcoder';
const SHORTCUT = 'Control+Alt+Space';
/** Show it: grab part of the screen for FreeAgentCoder. */
const SHOW_SHORTCUT = 'Control+Alt+S';
/** The card is 376 wide; the window adds 4 on each side for its edge, and no room for a shadow (it showed as a frame). */
const WIDTH = 384;
const MARGIN = 14;
/** Shown by itself at most this often; asked for, any time. */
const QUIET = 30 * 60 * 1000;
/** Unlocking after at least this long counts as opening the laptop. */
const AWAY = 15 * 60 * 1000;

const args = process.argv.slice(1);
const DEMO = args.includes('--demo');
const SNAPSHOT = args.includes('--snapshot') ? args[args.indexOf('--snapshot') + 1] : '';
const SNAP_MODE = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : 'today';
/** --voice-test <audio file>: transcribes it with the saved key and prints the text, to check voice end to end. */
const VOICE_TEST = args.includes('--voice-test') ? args[args.indexOf('--voice-test') + 1] : '';
/** --theme <name> with --snapshot: draw a look without changing the saved one. */
const SNAP_THEME = args.includes('--theme') ? args[args.indexOf('--theme') + 1] : '';
const THEMES = new Set(['standard', 'mono', 'sunset']);
/** --brain-test "<request>": prints the plan Fyx would make for it, and does nothing. */
const BRAIN_TEST = args.includes('--brain-test') ? args[args.indexOf('--brain-test') + 1] : '';

let win;
let tray;
let lockedAt = 0;
let shortcutOk = false;
let showShortcutOk = false;
/** A screen grab in progress: the picture, the screen it came from, and the window that was in front. */
let grab;
let captureWin;
/** The "Hey Fyx" listener: Windows' own offline recognizer, run only while the person has it on. */
let wake;
let wakeState = 'off';
let lastWake = 0;
/** While the person checks "Hey Fyx" in Settings, what it hears goes to the card instead of opening the bar. */
let wakeTesting = false;
/** The Start menu's apps, for opening one by name; read once in the background. */
let startApps = [];

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return fallback;
    }
}

function writeJson(file, value) {
    fs.mkdirSync(DIR, { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(value, null, 2));
    fs.renameSync(temp, file);
}

function settings() {
    return { showOnOpen: true, startAtLogin: true, wakeWord: false, wakeThreshold: 0.6, target: 'desktop', theme: 'standard', lastShownAt: 0, ...readJson(FILES.settings, {}) };
}

function saveSettings(patch) {
    const next = { ...settings(), ...patch };
    writeJson(FILES.settings, next);
    return next;
}

/** The folder the extension writes to, and the secret only this app and the extension read. */
function prepare() {
    fs.mkdirSync(DIR, { recursive: true });
    // 0.2: "Hey Fyx" is on only after its setup has heard the person's voice, so one switched on before starts off.
    if ((settings().settingsVersion || 1) < 2) {
        saveSettings({ settingsVersion: 2, wakeWord: false });
    }
    if (!fs.existsSync(FILES.key)) {
        fs.writeFileSync(FILES.key, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
    }
}

function run(command, argv, cwd) {
    return new Promise((resolve) => {
        execFile(command, argv, { cwd, timeout: 4000, windowsHide: true }, (error, stdout) => resolve(error ? '' : String(stdout)));
    });
}

async function gitState(folder) {
    if (!fs.existsSync(path.join(folder, '.git'))) {
        return undefined;
    }
    const out = await run('git', ['status', '--porcelain=v1', '--branch'], folder);
    if (!out) {
        return undefined;
    }
    const lines = out.split(/\r?\n/).filter(Boolean);
    const branch = /^## (?:No commits yet on )?([^.\s]+)/.exec(lines[0] || '')?.[1] || '';
    return { folder, branch, changes: lines.filter((l) => !l.startsWith('##')).length };
}

const DEMO_DATA = (now) => {
    const h = 60 * 60 * 1000;
    return {
        snapshot: {
            tasks: [
                { prompt: 'Add trip sharing with a public link', kind: 'build', outcome: 'budget', at: now - 2.5 * h, project: 'packlight', folder: 'C:\\Work\\packlight' },
                { prompt: 'Make the dashboard work on phones', kind: 'build', outcome: 'completed', at: now - 14 * h, project: 'packlight', folder: 'C:\\Work\\packlight' },
                { prompt: 'Fix the cart total when a coupon is applied', kind: 'fix', outcome: 'completed', at: now - 16 * h, project: 'bakery-shop', folder: 'C:\\Work\\bakery-shop' },
            ],
            projects: [
                { name: 'packlight', folder: 'C:\\Work\\packlight' },
                { name: 'bakery-shop', folder: 'C:\\Work\\bakery-shop' },
            ],
        },
        todos: [
            { id: 'd1', text: 'Reply to the Marketplace reviews', done: false, at: now - 20 * h },
            { id: 'd2', text: 'Record the 15-second Fyx demo', done: false, at: now - 3 * h, dueAt: now + 25 * 60 * 1000 },
            { id: 'd4', text: 'Fix the login error in packlight', done: false, at: now - 1 * h, agent: 'working', sentAt: now - 4 * 60 * 1000 },
            { id: 'd3', text: 'Send the invoice to the bakery', done: true, at: now - 30 * h, doneAt: now - 1 * h },
        ],
        git: [
            { folder: 'C:\\Work\\packlight', branch: 'main', changes: 4 },
            { folder: 'C:\\Work\\bakery-shop', branch: 'main', changes: 0 },
        ],
        user: 'Prateek',
    };
};

async function today() {
    const now = Date.now();
    if (DEMO || SNAPSHOT) {
        return { ...buildToday({ ...DEMO_DATA(now), now }), voice: true, target: settings().target, theme: SNAP_THEME || settings().theme };
    }
    syncAgentTodos();
    const snapshot = readJson(FILES.today, undefined);
    const todos = readJson(FILES.todos, []);
    const folders = (snapshot?.projects || []).slice(0, 3).map((p) => p.folder);
    const git = (await Promise.all(folders.map(gitState))).filter(Boolean);
    const user = (await run('git', ['config', '--global', 'user.name'])).trim() || os.userInfo().username;
    return { ...buildToday({ snapshot, todos, git, user, now }), voice: groqKeys().length > 0, linked: !!snapshot, target: settings().target, theme: settings().theme };
}

function todos() {
    return readJson(FILES.todos, []);
}

/** To-dos FreeAgentCoder was working on, ticked off (or marked stopped) from what it says it finished. */
function syncAgentTodos() {
    if (DEMO || SNAPSHOT) {
        return [];
    }
    const { todos: next, changed } = settleAgentTodos(todos(), readJson(FILES.today, {})?.tasks);
    if (changed.length) {
        saveTodos(next);
    }
    return changed;
}

/** FreeAgentCoder wrote what it did: settle the to-dos it was on, say so, and refresh the card if it is open. */
let watchTimer;
function watchExtension() {
    try {
        fs.watch(DIR, (_event, file) => {
            if (file !== 'today.json') {
                return;
            }
            clearTimeout(watchTimer);
            watchTimer = setTimeout(() => {
                for (const t of syncAgentTodos()) {
                    if (Notification.isSupported()) {
                        const note = new Notification({ title: t.done ? 'FreeAgentCoder finished it' : 'FreeAgentCoder stopped', body: t.text });
                        note.on('click', () => void show('today'));
                        note.show();
                    }
                }
                if (win && win.isVisible()) {
                    win.webContents.send('fyx:refresh');
                }
            }, 400);
        });
    } catch {
        // Without watching, the card still catches up each time it opens.
    }
}

function saveTodos(list) {
    if (!DEMO && !SNAPSHOT) {
        writeJson(FILES.todos, list.slice(-200));
    }
}

/** Whether keys can be kept encrypted (Windows: DPAPI; macOS: the keychain). */
function canEncrypt() {
    try {
        return safeStorage.isEncryptionAvailable();
    } catch {
        return false;
    }
}

function linkSecret() {
    return fs.existsSync(FILES.key) ? fs.readFileSync(FILES.key, 'utf8').trim() : '';
}

/** Keys shared from FreeAgentCoder (after the person allowed it in VS Code), decrypted with the shared secret. */
function sharedKeys() {
    const secret = linkSecret();
    return secret ? readSharedKeys(DIR, secret) : [];
}

/** Every Groq key Fyx may use: the one pasted here first, then FreeAgentCoder's. */
function groqKeys() {
    return [...new Set([groqKey(), ...sharedKeys().filter((k) => k.provider === 'groq').map((k) => k.secret)].filter(Boolean))];
}

function geminiKeys() {
    return [...new Set(sharedKeys().filter((k) => k.provider === 'gemini').map((k) => k.secret))];
}

/** Where the voice-and-smarts keys come from, for Settings: never the keys themselves. */
function keySource() {
    const own = groqKey();
    const shared = sharedKeys();
    return {
        own: own ? own.slice(-4) : '',
        groq: shared.filter((k) => k.provider === 'groq').length,
        gemini: shared.filter((k) => k.provider === 'gemini').length,
    };
}

function groqKey() {
    const stored = settings().groqKey;
    if (stored && canEncrypt()) {
        try {
            return safeStorage.decryptString(Buffer.from(stored, 'base64'));
        } catch {
            return process.env.GROQ_API_KEY || '';
        }
    }
    return process.env.GROQ_API_KEY || '';
}

/** Speech to text with the person's own free Groq key (Whisper): about 2,000 recordings a day on the free tier. */
async function transcribe(bytes, type = 'audio/webm', name = 'speech.webm') {
    const keys = groqKeys();
    if (!keys.length) {
        return { error: 'no-key' };
    }
    let last = { error: "Couldn't reach Groq. Check the connection." };
    for (const key of keys) {
        last = await transcribeWith(key, bytes, type, name);
        // A refused or spent key: the next one may still work.
        if (!last.error || !/refused|limit/.test(last.error)) {
            return last;
        }
    }
    return last;
}

async function transcribeWith(key, bytes, type, name) {
    try {
        const form = new FormData();
        form.append('file', new Blob([Buffer.from(bytes)], { type }), name);
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'json');
        // Names it would otherwise spell its own way ("fix", "free agent coder", "pack light").
        form.append('prompt', ['Fyx', 'FreeAgentCoder', 'VS Code', ...projectsList().map((p) => p.name)].join(', '));
        const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(20000) });
        if (!res.ok) {
            const detail = (await res.text().catch(() => '')).slice(0, 200);
            return { error: res.status === 401 ? 'The Groq key was refused. Check it in Settings.' : res.status === 429 ? "Groq's free limit is reached for now. Try again soon." : `Groq answered ${res.status}. ${detail}` };
        }
        const body = await res.json();
        return { text: String(body.text || '').trim() };
    } catch {
        return { error: "Couldn't reach Groq. Check the connection." };
    }
}

const tell = (event) => win && !win.isDestroyed() && win.webContents.send('fyx:wake', event);

function startWake() {
    if (wake || process.platform !== 'win32') {
        return;
    }
    wakeState = 'starting';
    const script = path.join(__dirname, 'scripts', 'wake.ps1');
    const threshold = String(settings().wakeThreshold || 0.6);
    wake = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-MinConfidence', threshold], { windowsHide: true });
    let buffered = '';
    wake.stdout.on('data', (chunk) => {
        buffered += chunk.toString();
        const lines = buffered.split(/\r?\n/);
        buffered = lines.pop();
        for (const line of lines) {
            const [word, ...rest] = line.trim().split(' ');
            if (word === 'READY') {
                wakeState = 'listening';
                tell({ type: 'ready' });
            } else if (word === 'ERROR') {
                wakeState = rest.join(' ') || 'error';
                tell({ type: 'error', text: wakeState });
            } else if (word === 'LEVEL') {
                tell({ type: 'level', level: Number(rest[0]) || 0 });
            } else if (word === 'WAKE' || word === 'MISS') {
                const confidence = Number(rest[0]) || 0;
                if (wakeTesting) {
                    tell({ type: word === 'WAKE' ? 'heard' : 'miss', confidence, text: rest.slice(1).join(' ') });
                } else if (word === 'WAKE' && Date.now() - lastWake > 4000) {
                    lastWake = Date.now();
                    void show('bar', false, true);
                }
            }
        }
    });
    wake.on('exit', () => {
        wake = undefined;
        if (wakeState === 'listening' || wakeState === 'starting') {
            wakeState = 'stopped';
        }
    });
}

function stopWake() {
    wakeState = 'off';
    if (wake) {
        wake.kill();
        wake = undefined;
    }
}

function loadStartApps() {
    if (process.platform !== 'win32') {
        return;
    }
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress'], { timeout: 30000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
        if (error) {
            return;
        }
        try {
            const list = JSON.parse(stdout);
            startApps = Array.isArray(list) ? list : [list];
        } catch {
            // Keep the apps Fyx knows by itself.
        }
    });
}

/** Projects FreeAgentCoder worked in (from the extension's snapshot), for the model and for "run packlight". */
function projectsList() {
    if (DEMO || SNAPSHOT) {
        return DEMO_DATA(Date.now()).snapshot.projects;
    }
    return (readJson(FILES.today, {})?.projects || []).filter((p) => p && p.name && p.folder).map((p) => ({ name: p.name, folder: p.folder }));
}

/** The extension has started since this app made its secret: links to it will be understood. */
function connected() {
    return DEMO || SNAPSHOT || fs.existsSync(FILES.today);
}

async function launch(name) {
    const target = findApp(name, startApps);
    if (!target) {
        return { ok: false, text: `I couldn't find an app called ${name} on this computer.` };
    }
    if (target.kind === 'uri') {
        await shell.openExternal(target.value);
    } else if (target.kind === 'appid') {
        spawn('explorer.exe', [`shell:AppsFolder\\${target.value}`], { detached: true, stdio: 'ignore' }).unref();
    } else {
        const child = spawn(target.value, [], { detached: true, stdio: 'ignore' });
        child.on('error', () => target.fallback && spawn(target.fallback, [], { detached: true, stdio: 'ignore' }).unref());
        child.unref();
    }
    return { ok: true, text: `Opened ${target.label}`, external: true };
}

/** The open to-do a sentence means: the one sharing most of its words. */
function bestTodo(text) {
    const words = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]{3,}/g) || []);
    const said = words(text);
    let best;
    let score = 0;
    for (const todo of todos().filter((t) => !t.done)) {
        const own = words(todo.text);
        const shared = [...own].filter((w) => said.has(w)).length / Math.max(own.size, 1);
        if (shared > score) {
            best = todo;
            score = shared;
        }
    }
    return score >= 0.4 ? best : undefined;
}

const RECONNECT = 'VS Code is not connected yet: in VS Code press Ctrl+Shift+P, run "Developer: Reload Window" once, then try again.';

/** Does a checked plan, one action after another, and says how each went. */
async function execute(plan, target = 'desktop') {
    const results = [];
    let refresh = false;
    for (const original of plan.actions) {
        const a = target === 'desktop' && (original.type === 'vscode_task' || original.type === 'run_project') ? { type: 'suggest_vscode', text: original.type === 'run_project' ? 'Run it' : original.text, project: original.project } : original;
        try {
            switch (a.type) {
                case 'suggest_vscode':
                    results.push({ ok: true, text: `For FreeAgentCoder${a.project ? ` in ${a.project.name}` : ''}: ${a.text}`, suggest: { text: a.text, folder: a.project?.folder } });
                    break;
                case 'open_app':
                    results.push(await launch(a.name));
                    break;
                case 'open_folder': {
                    const where = a.project ? a.project.folder : app.getPath(a.place);
                    const problem = await shell.openPath(where);
                    results.push(problem ? { ok: false, text: `I couldn't open ${a.project ? a.project.name : `your ${a.place}`}: ${problem}` } : { ok: true, text: a.project ? `Opened ${a.project.name}'s files` : `Opened your ${a.place}`, external: true });
                    break;
                }
                case 'open_url':
                    await shell.openExternal(a.url);
                    results.push({ ok: true, text: `Opened ${new URL(a.url).hostname}`, external: true });
                    break;
                case 'web_search':
                    await shell.openExternal(`https://www.google.com/search?q=${encodeURIComponent(a.query)}`);
                    results.push({ ok: true, text: `Searched the web for "${a.query}"`, external: true });
                    break;
                case 'add_todo':
                    saveTodos([...todos(), { id: crypto.randomUUID(), text: a.text, done: false, at: Date.now() }]);
                    results.push({ ok: true, text: `Added to-do: ${a.text}` });
                    refresh = true;
                    break;
                case 'remind': {
                    const at = dueAt(a, Date.now());
                    saveTodos([...todos(), { id: crypto.randomUUID(), text: a.text, done: false, at: Date.now(), dueAt: at }]);
                    const day = new Date(at).toDateString() === new Date().toDateString() ? '' : ' tomorrow';
                    results.push({ ok: true, text: `Reminder at ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${day}: ${a.text}` });
                    refresh = true;
                    break;
                }
                case 'complete_todo': {
                    const todo = bestTodo(a.text);
                    if (todo) {
                        saveTodos(todos().map((t) => (t.id === todo.id ? { ...t, done: true, doneAt: Date.now() } : t)));
                        results.push({ ok: true, text: `Ticked off: ${todo.text}` });
                        refresh = true;
                    } else {
                        results.push({ ok: false, text: "I couldn't find that one in your to-dos." });
                    }
                    break;
                }
                case 'open_project':
                    await openFolder(a.project.folder);
                    results.push({ ok: true, text: `Opened ${a.project.name} in VS Code`, external: true });
                    break;
                case 'run_project':
                case 'vscode_task':
                    if (!connected()) {
                        results.push({ ok: false, text: RECONNECT });
                        break;
                    }
                    await toVsCode(a.type === 'run_project' ? 'Run it' : a.text, a.project?.folder);
                    results.push({ ok: true, text: a.type === 'run_project' ? `Starting ${a.project.name} in VS Code` : `Sent to FreeAgentCoder${a.project ? ` in ${a.project.name}` : ''}`, external: true });
                    break;
            }
        } catch (error) {
            results.push({ ok: false, text: `That didn't work: ${error.message}` });
        }
    }
    return { results, refresh };
}

/** A plan from the model, with the person's own free Groq key; undefined without a key or an answer. */
async function smartPlan(text, ctx) {
    // The larger open model splits and completes requests better; the smaller one and Gemini take over when it is busy.
    const tries = [
        ...groqKeys().flatMap((key) => ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'].map((model) => ({ url: 'https://api.groq.com/openai/v1/chat/completions', key, model, extra: { reasoning_effort: 'low', max_completion_tokens: 900 } }))),
        ...geminiKeys().map((key) => ({ url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key, model: 'gemini-2.5-flash', extra: { max_tokens: 900 } })),
    ];
    for (const t of tries) {
        try {
            const res = await fetch(t.url, {
                method: 'POST',
                headers: { Authorization: `Bearer ${t.key}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: t.model, messages: messages(text, ctx), temperature: 0.2, response_format: { type: 'json_object' }, ...t.extra }),
                signal: AbortSignal.timeout(20000),
            });
            if (!res.ok) {
                continue;
            }
            const body = await res.json();
            const plan = parsePlan(body.choices?.[0]?.message?.content, ctx.projects, ctx.target);
            if (plan) {
                return plan;
            }
        } catch {
            // The next model, then the plain rules.
        }
    }
    return undefined;
}

function context(opts = {}) {
    const target = opts.target === 'vscode' ? 'vscode' : 'desktop';
    return { now: Date.now(), projects: projectsList(), todos: todos().filter((t) => !t.done), spoken: !!opts.spoken, fallback: opts.fallback === 'todo' ? 'todo' : 'vscode', target };
}

/** Reminders that are due: a notification, and the card with the reminder on it. */
function checkReminders() {
    const now = Date.now();
    const due = todos().filter((t) => t.dueAt && !t.done && !t.reminded && t.dueAt <= now);
    if (!due.length) {
        return;
    }
    saveTodos(todos().map((t) => (due.some((d) => d.id === t.id) ? { ...t, reminded: true } : t)));
    for (const t of due) {
        if (Notification.isSupported()) {
            const note = new Notification({ title: 'Fyx reminder', body: t.text });
            note.on('click', () => void show('today'));
            note.show();
        }
    }
    void show('today', false).then(() => win.webContents.send('fyx:toast', { text: `Reminder: ${due.map((t) => t.text).join(' · ')}` }));
}

/** Hands a request to FreeAgentCoder in VS Code; with a folder, VS Code opens that project for it. */
/** The title of the window in front, to say where a screen grab came from; empty when it cannot be read. */
function foregroundTitle() {
    if (process.platform !== 'win32') {
        return Promise.resolve('');
    }
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'scripts', 'foreground.ps1')]).then((t) => {
        const title = t.trim();
        return /^(fyx|)$/i.test(title) ? '' : title.slice(0, 140);
    });
}

/** The full-screen layer to drag a box on, over a picture of the screen. */
function openCapture(image, bounds, demo) {
    captureWin = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        show: false,
        frame: false,
        resizable: false,
        movable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        fullscreenable: false,
        enableLargerThanScreen: true,
        backgroundColor: '#000000',
        paintWhenInitiallyHidden: true,
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
    });
    captureWin.setAlwaysOnTop(true, 'screen-saver');
    captureWin.loadFile(path.join(__dirname, 'ui', 'capture.html'));
    captureWin.webContents.once('did-finish-load', () => {
        captureWin.webContents.send('fyx:capture', { image, demo });
        if (!SNAPSHOT) {
            captureWin.show();
            captureWin.focus();
        }
    });
    captureWin.on('closed', () => {
        captureWin = undefined;
    });
}

/** Show it: a picture of the screen under the pointer, then a box dragged round what matters. Nothing leaves yet. */
async function startCapture() {
    if (captureWin || grab) {
        return;
    }
    const from = foregroundTitle();
    if (win.isVisible()) {
        win.hide();
        await new Promise((r) => setTimeout(r, 160));
    }
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const thumbnailSize = { width: Math.round(display.size.width * display.scaleFactor), height: Math.round(display.size.height * display.scaleFactor) };
    let sources = [];
    try {
        sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize });
    } catch {
        // Said on the card below.
    }
    const source = sources.find((s) => s.display_id === String(display.id)) || sources[0];
    if (!source || source.thumbnail.isEmpty()) {
        void show('bar', false, false, { toast: "Fyx couldn't take a picture of the screen. Try again, or check Windows privacy settings for screen capture." });
        return;
    }
    grab = { image: source.thumbnail, bounds: display.bounds, from };
    openCapture(source.thumbnail.toDataURL(), display.bounds);
}

/** The box was drawn: the picture is cut, kept for this one request, and shown on the card before anything is sent. */
async function finishCapture(rect) {
    const taken = grab;
    grab = undefined;
    captureWin?.close();
    if (!rect || !taken) {
        return;
    }
    const size = taken.image.getSize();
    const scale = size.width / taken.bounds.width;
    const x = Math.max(0, Math.round(rect.x * scale));
    const y = Math.max(0, Math.round(rect.y * scale));
    let shot = taken.image.crop({ x, y, width: Math.min(size.width - x, Math.round(rect.w * scale)), height: Math.min(size.height - y, Math.round(rect.h * scale)) });
    const fit = (img, max) => {
        const { width, height } = img.getSize();
        return Math.max(width, height) > max ? img.resize(width >= height ? { width: max, quality: 'best' } : { height: max, quality: 'best' }) : img;
    };
    // Plenty to read text by, as when a screenshot is pasted into the chat.
    shot = fit(shot, 2000);
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
    fs.mkdirSync(FILES.shots, { recursive: true });
    fs.writeFileSync(path.join(FILES.shots, `${id}.png`), shot.toPNG());
    fs.writeFileSync(path.join(FILES.shots, `${id}.thumb`), `data:image/jpeg;base64,${fit(shot, 160).toJPEG(70).toString('base64')}`);
    const preview = `data:image/jpeg;base64,${fit(shot, 720).toJPEG(82).toString('base64')}`;
    void show('show', false, false, { shot: { id, preview, from: await taken.from } });
}

/** Screen grabs are for one request: any left from a day ago are removed. */
function sweepShots() {
    try {
        for (const name of fs.readdirSync(FILES.shots)) {
            const file = path.join(FILES.shots, name);
            if (Date.now() - fs.statSync(file).mtimeMs > 24 * 60 * 60 * 1000) {
                fs.rmSync(file, { force: true });
            }
        }
    } catch {
        // No grabs yet.
    }
}

function toVsCode(text, folder, shot) {
    const key = fs.existsSync(FILES.key) ? fs.readFileSync(FILES.key, 'utf8').trim() : '';
    const params = new URLSearchParams({ q: text });
    if (folder) {
        params.set('folder', folder);
    }
    if (shot) {
        params.set('shot', shot);
    }
    if (key) {
        params.set('k', key);
    }
    return shell.openExternal(`vscode://${EXTENSION}/ask?${params.toString()}`);
}

function openFolder(folder) {
    return shell.openExternal(`vscode://file/${folder.replace(/\\/g, '/')}`);
}

/**
 * The tray icon: FreeAgentCoder's mark (media/icon.svg), white on its terracotta tile, drawn here with smoothed edges
 * so the app ships no image files.
 */
function markIcon() {
    const size = 32;
    const px = Buffer.alloc(size * size * 4);
    // The mark in its 24-unit box, as rectangles: two brackets and the centre square.
    const mark = [[3, 3, 16, 7], [3, 3, 7, 16], [8, 17, 21, 21], [17, 8, 21, 21], [10, 10, 14, 14]];
    const inMark = (u, v) => mark.some(([x1, y1, x2, y2]) => u >= x1 && u < x2 && v >= y1 && v < y2);
    const radius = 7;
    const inTile = (x, y) => {
        const cx = Math.min(Math.max(x, radius), size - radius);
        const cy = Math.min(Math.max(y, radius), size - radius);
        return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
    };
    const tile = [217, 119, 87];
    const steps = 4;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let tileHits = 0;
            let markHits = 0;
            for (let sy = 0; sy < steps; sy++) {
                for (let sx = 0; sx < steps; sx++) {
                    const fx = x + (sx + 0.5) / steps;
                    const fy = y + (sy + 0.5) / steps;
                    if (!inTile(fx, fy)) {
                        continue;
                    }
                    tileHits++;
                    // The mark fills the middle of the tile, as in the app icon.
                    if (inMark(3 + ((fx - 4) * 18) / 24, 3 + ((fy - 4) * 18) / 24)) {
                        markHits++;
                    }
                }
            }
            const total = steps * steps;
            const white = markHits / Math.max(tileHits, 1);
            const i = (y * size + x) * 4;
            px[i] = Math.round(tile[2] + (255 - tile[2]) * white);
            px[i + 1] = Math.round(tile[1] + (255 - tile[1]) * white);
            px[i + 2] = Math.round(tile[0] + (255 - tile[0]) * white);
            px[i + 3] = Math.round((tileHits / total) * 255);
        }
    }
    return nativeImage.createFromBitmap(px, { width: size, height: size });
}

function place(height) {
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    win.setBounds({ x: area.x + area.width - WIDTH - MARGIN + 4, y: area.y + MARGIN - 4, width: WIDTH, height: Math.min(Math.max(height, 120), area.height - MARGIN) });
}

function createWindow() {
    win = new BrowserWindow({
        width: WIDTH,
        height: 560,
        show: false,
        frame: false,
        transparent: true,
        resizable: false,
        movable: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        fullscreenable: false,
        backgroundColor: '#00000000',
        paintWhenInitiallyHidden: true,
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'floating');
    win.loadFile(path.join(__dirname, 'ui', 'index.html'), { query: { snapshot: SNAPSHOT ? '1' : '' } });
    win.on('blur', () => win.webContents.send('fyx:blur'));
}

async function show(mode, auto = false, listen = false, extra = {}) {
    const now = Date.now();
    const s = settings();
    if (auto && (!s.showOnOpen || now - (s.lastShownAt || 0) < QUIET)) {
        return;
    }
    saveSettings({ lastShownAt: now });
    place(560);
    win.webContents.send('fyx:open', { mode, auto, listen, ...extra, data: await today(), shortcut: shortcutOk ? 'Ctrl+Alt+Space' : '' });
    if (!win.isVisible()) {
        win.showInactive();
    }
    if (mode === 'bar' || !auto) {
        win.focus();
    }
}

function hide() {
    if (win && win.isVisible()) {
        win.hide();
    }
}

/** The one name Fyx starts under at sign-in. Earlier builds used two others, which are cleared, so "off" means off. */
const LOGIN_NAME = 'Fyx';
const OLD_LOGIN_NAMES = ['com.codeloft.fyx', process.execPath];

function setLogin(on) {
    // Run as "electron <app folder> --login" while not packaged, and as the app itself once it is.
    const options = app.isPackaged ? { openAtLogin: on, args: ['--login'] } : { openAtLogin: on, path: process.execPath, args: [path.resolve(__dirname), '--login'] };
    for (const name of OLD_LOGIN_NAMES) {
        app.setLoginItemSettings({ ...options, openAtLogin: false, name });
    }
    app.setLoginItemSettings({ ...options, name: LOGIN_NAME });
}

function buildTray() {
    tray = new Tray(markIcon());
    tray.setToolTip(shortcutOk ? 'Fyx · Ctrl+Alt+Space' : 'Fyx');
    const menu = () =>
        Menu.buildFromTemplate([
            { label: "Today's card", click: () => show('today') },
            { label: 'Show it to FreeAgentCoder', accelerator: showShortcutOk ? 'Ctrl+Alt+S' : undefined, click: () => void startCapture() },
            { label: 'Tell Fyx something', accelerator: shortcutOk ? 'Ctrl+Alt+Space' : undefined, click: () => show('bar') },
            { type: 'separator' },
            { label: 'Show when I open the laptop', type: 'checkbox', checked: settings().showOnOpen, click: (item) => saveSettings({ showOnOpen: item.checked }) },
            { label: 'Start with my computer', type: 'checkbox', checked: settings().startAtLogin, click: (item) => (saveSettings({ startAtLogin: item.checked }), setLogin(item.checked)) },
            ...(process.platform === 'win32' ? [{ label: 'Listen for "Hey Fyx"', type: 'checkbox', checked: settings().wakeWord, click: (item) => (saveSettings({ wakeWord: item.checked }), item.checked ? startWake() : stopWake()) }] : []),
            { type: 'separator' },
            { label: 'Quit Fyx', click: () => app.quit() },
        ]);
    tray.setContextMenu(menu());
    tray.on('click', () => (win.isVisible() ? hide() : show('today')));
    tray.on('right-click', () => tray.setContextMenu(menu()));
}

function wireIpc() {
    ipcMain.handle('fyx:today', () => today());
    ipcMain.on('fyx:hide', () => hide());
    ipcMain.on('fyx:resize', (_e, height) => win && place(Math.ceil(height)));
    ipcMain.handle('fyx:todos', () => todos());
    ipcMain.handle('fyx:addTodo', (_e, text) => {
        const list = todos();
        const item = { id: crypto.randomUUID(), text: String(text).trim().slice(0, 300), done: false, at: Date.now() };
        if (item.text) {
            saveTodos([...list, item]);
        }
        return item;
    });
    ipcMain.handle('fyx:toggleTodo', (_e, id) => {
        const list = todos().map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: t.done ? undefined : Date.now() } : t));
        saveTodos(list);
        return true;
    });
    // "Do it": the to-do goes to FreeAgentCoder and shows it is with it until the agent finishes.
    ipcMain.handle('fyx:doTodo', async (_e, id) => {
        if (!connected()) {
            return { ok: false, text: RECONNECT };
        }
        const todo = todos().find((t) => t.id === id);
        if (!todo) {
            return { ok: false, text: 'That to-do is gone.' };
        }
        saveTodos(todos().map((t) => (t.id === id ? { ...t, agent: 'working', sentAt: Date.now() } : t)));
        await toVsCode(todo.text);
        return { ok: true };
    });
    ipcMain.handle('fyx:pinTodo', (_e, id) => (saveTodos(todos().map((t) => ({ ...t, pinned: t.id === id && !t.pinned }))), true));
    ipcMain.on('fyx:notify', (_e, { title, body }) => {
        if (Notification.isSupported()) {
            const note = new Notification({ title: String(title).slice(0, 80), body: String(body).slice(0, 200) });
            note.on('click', () => void show('today'));
            note.show();
        }
    });
    ipcMain.handle('fyx:removeTodo', (_e, id) => (saveTodos(todos().filter((t) => t.id !== id)), true));
    // What the person typed or said: understood by the model when there is a key, by plain rules otherwise, then done.
    ipcMain.handle('fyx:ask', async (_e, text, opts = {}) => {
        const line = String(text || '').trim().slice(0, 1000);
        if (!line) {
            return { reply: '', results: [] };
        }
        const ctx = context(opts);
        const smart = await smartPlan(line, ctx);
        const plan = smart || offlinePlan(line, ctx);
        const done = await execute(plan, ctx.target);
        return { reply: plan.reply, results: done.results, refresh: done.refresh, close: done.results.length > 0 && done.results.every((r) => r.ok && r.external), smart: !!smart };
    });
    ipcMain.handle('fyx:wakeTest', (_e, on) => {
        wakeTesting = !!on;
        if (on) {
            startWake();
        } else if (!settings().wakeWord) {
            // Setup left before it finished: nothing keeps listening.
            stopWake();
        }
        return { wakeState };
    });
    ipcMain.handle('fyx:wakeOff', () => {
        saveSettings({ wakeWord: false });
        wakeTesting = false;
        stopWake();
        return true;
    });
    ipcMain.handle('fyx:saveTarget', (_e, target) => (saveSettings({ target: target === 'vscode' ? 'vscode' : 'desktop' }), true));
    ipcMain.handle('fyx:saveTheme', (_e, theme) => (saveSettings({ theme: THEMES.has(theme) ? theme : 'standard' }), true));
    // Asks FreeAgentCoder in VS Code for the person's keys; VS Code asks them before sharing anything.
    ipcMain.handle('fyx:shareKeys', async () => {
        if (!connected()) {
            return { ok: false, text: RECONNECT };
        }
        await shell.openExternal(`vscode://${EXTENSION}/share-keys?${new URLSearchParams({ k: linkSecret() }).toString()}`);
        return { ok: true };
    });
    ipcMain.handle('fyx:removeOwnKey', () => (saveSettings({ groqKey: undefined }), true));
    // The person's own "Hey Fyx" confidences from the check: the bar it must clear is set just under them.
    ipcMain.handle('fyx:wakeCalibrate', (_e, confidences) => {
        const heard = (Array.isArray(confidences) ? confidences : []).map(Number).filter((c) => c > 0 && c <= 1);
        if (!heard.length) {
            return { threshold: settings().wakeThreshold };
        }
        const threshold = Number(Math.max(0.3, Math.min(0.85, Math.min(...heard) * 0.85)).toFixed(2));
        saveSettings({ wakeThreshold: threshold, wakeWord: true });
        wakeTesting = false;
        stopWake();
        startWake();
        return { threshold };
    });
    ipcMain.handle('fyx:toVsCode', async (_e, { text, folder }) => {
        if (!connected()) {
            return { ok: false, text: RECONNECT };
        }
        await toVsCode(String(text), folder ? String(folder) : undefined);
        return { ok: true };
    });
    ipcMain.handle('fyx:openFolder', async (_e, folder) => (await openFolder(String(folder)), true));
    ipcMain.handle('fyx:settings', () => ({ showOnOpen: settings().showOnOpen, startAtLogin: settings().startAtLogin, wakeWord: settings().wakeWord, wakeThreshold: settings().wakeThreshold, wakeState, windows: process.platform === 'win32', voice: groqKeys().length > 0, keys: keySource(), target: settings().target, theme: SNAP_THEME || settings().theme, version: VERSION, canEncrypt: canEncrypt() }));
    ipcMain.handle('fyx:saveVoiceKey', (_e, key) => {
        const clean = String(key || '').trim();
        if (!clean) {
            saveSettings({ groqKey: undefined });
            return { ok: true };
        }
        if (!canEncrypt()) {
            return { ok: false, error: "This computer can't keep the key encrypted. Set GROQ_API_KEY instead." };
        }
        saveSettings({ groqKey: safeStorage.encryptString(clean).toString('base64') });
        return { ok: true };
    });
    ipcMain.handle('fyx:saveToggles', (_e, patch) => {
        const next = saveSettings({ showOnOpen: !!patch.showOnOpen, startAtLogin: !!patch.startAtLogin, wakeWord: !!patch.wakeWord });
        setLogin(next.startAtLogin);
        if (next.wakeWord) {
            startWake();
        } else {
            stopWake();
        }
        return true;
    });
    ipcMain.handle('fyx:transcribe', (_e, bytes) => transcribe(bytes));
    ipcMain.handle('fyx:capture', () => (void startCapture(), true));
    ipcMain.on('fyx:captured', (_e, rect) => {
        const ok = rect && [rect.x, rect.y, rect.w, rect.h].every((n) => Number.isFinite(n)) && rect.w >= 8 && rect.h >= 8;
        void finishCapture(ok ? rect : null);
    });
    // The picture and the request go to FreeAgentCoder together; the card follows it like a to-do it is doing.
    ipcMain.handle('fyx:sendShot', async (_e, { id, text, folder, from }) => {
        if (!connected()) {
            return { ok: false, text: RECONNECT };
        }
        if (!/^[a-z0-9]{8,64}$/.test(String(id)) || !fs.existsSync(path.join(FILES.shots, `${id}.png`))) {
            return { ok: false, text: 'That picture is gone. Take it again with Ctrl+Alt+S.' };
        }
        const ask = String(text || '').trim().slice(0, 1500) || 'Fix what this shows';
        const prompt = `${ask}\n\n(The attached picture is what I see on my screen${from ? ` in "${String(from).slice(0, 140)}"` : ''}.)`;
        const project = projectsList().find((p) => p.folder === folder);
        saveTodos([...todos(), { id: crypto.randomUUID(), text: `${ask} (from your screen)`, prompt, done: false, at: Date.now(), agent: 'working', sentAt: Date.now() }]);
        await toVsCode(prompt, project?.folder, String(id));
        return { ok: true, text: `Sent with the picture to FreeAgentCoder${project ? ` in ${project.name}` : ''}` };
    });
    ipcMain.on('fyx:painted', async () => {
        if (!SNAPSHOT) {
            return;
        }
        await new Promise((r) => setTimeout(r, 900));
        const image = await win.webContents.capturePage();
        fs.writeFileSync(SNAPSHOT, image.toPNG());
        app.quit();
    });
}

// A snapshot, a voice test or a brain test runs beside the real app without waking it.
if (args.includes('--icon')) {
    app.whenReady().then(() => {
        fs.writeFileSync(args[args.indexOf('--icon') + 1], markIcon().resize({ width: 128, height: 128, quality: 'best' }).toPNG());
        app.quit();
    });
} else if (BRAIN_TEST) {
    app.whenReady().then(async () => {
        const ctx = context({ spoken: true, fallback: 'todo' });
        const smart = await smartPlan(BRAIN_TEST, ctx);
        console.log(JSON.stringify({ smart: !!smart, plan: smart || offlinePlan(BRAIN_TEST, ctx) }, (k, v) => (k === 'folder' ? undefined : v)));
        app.quit();
    });
} else if (VOICE_TEST) {
    app.whenReady().then(async () => {
        const ext = path.extname(VOICE_TEST).slice(1).toLowerCase() || 'webm';
        const result = await transcribe(fs.readFileSync(VOICE_TEST), `audio/${ext === 'mp3' ? 'mpeg' : ext}`, `speech.${ext}`);
        console.log(JSON.stringify(result));
        app.quit();
    });
} else if (!SNAPSHOT && !app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => show('today'));
    app.whenReady().then(async () => {
        if (process.platform === 'win32') {
            // Windows shows notifications only for a known app: the installed one's id, or Electron itself while unpackaged.
            app.setAppUserModelId(app.isPackaged ? 'com.codeloft.fyx' : process.execPath);
        }
        session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'media'));
        createWindow();
        wireIpc();
        if (SNAPSHOT) {
            win.webContents.once('did-finish-load', async () => {
                place(560);
                const demos = {
                    answer: { mode: 'bar', demo: { answer: { said: 'remind me at 5 to call the client and open spotify', reply: "Done. I'll remind you at 5 and Spotify is opening.", results: [{ ok: true, text: 'Reminder at 5:00 PM: call the client' }, { ok: true, text: 'Opened Spotify' }], smart: true } } },
                    listening: { mode: 'bar', demo: { voice: { step: 'listening', heard: true } } },
                    focus: { mode: 'today', demo: { focus: { id: 'd1', endsAt: Date.now() + 18 * 60 * 1000 + 24000, total: 25 * 60 * 1000 } } },
                    waketest: { mode: 'waketest', demo: { wake: { step: 'listen', ready: true, level: 34, tries: [{ ok: true, confidence: 0.91, text: 'hey fix' }], since: Date.now() } } },
                    setup: { mode: 'waketest', demo: { wake: { step: 'intro', ready: true, level: 22, tries: [], since: 0 } } },
                    show: { mode: 'show', shot: { id: 'demo1234', preview: nativeImage.createFromPath(path.join(__dirname, '..', '..', 'freeagentcoder', 'media', 'gallery', 'away.png')).resize({ width: 720 }).toDataURL(), from: 'localhost:5173 - Google Chrome' } },
                    split: { mode: 'today', demo: { answer: { said: 'add a to do i have to learn unit3 from software testing and disaster', reply: 'Added two to-dos: Software Testing and Disaster Management, Unit 3.', results: [{ ok: true, text: 'Added to-do: Learn Unit 3 of Software Testing' }, { ok: true, text: 'Added to-do: Learn Unit 3 of Disaster Management' }, { ok: true, text: 'For FreeAgentCoder in packlight: add a login page', suggest: { text: 'add a login page' } }], smart: true } } },
                };
                if (SNAP_MODE === 'capture') {
                    // The layer to drag on, over a picture, with a box drawn: written out instead of the card.
                    const picture = nativeImage.createFromPath(path.join(__dirname, '..', '..', 'freeagentcoder', 'media', 'gallery', 'hero.png')).resize({ width: 1280, height: 800 });
                    openCapture(picture.toDataURL(), { x: 0, y: 0, width: 1280, height: 800 }, { x: 330, y: 190, w: 560, h: 300 });
                    captureWin.webContents.once('did-finish-load', async () => {
                        await new Promise((r) => setTimeout(r, 1200));
                        fs.writeFileSync(SNAPSHOT, (await captureWin.webContents.capturePage()).toPNG());
                        app.quit();
                    });
                    return;
                }
                const snap = demos[SNAP_MODE] || { mode: SNAP_MODE };
                win.webContents.send('fyx:open', { mode: snap.mode, demo: snap.demo, shot: snap.shot, auto: false, data: await today(), shortcut: 'Ctrl+Alt+Space' });
            });
            return;
        }
        prepare();
        shortcutOk = globalShortcut.register(SHORTCUT, () => (win.isVisible() && win.isFocused() ? hide() : show('bar')));
        showShortcutOk = globalShortcut.register(SHOW_SHORTCUT, () => void startCapture());
        sweepShots();
        buildTray();
        if (settings().startAtLogin && !DEMO) {
            setLogin(true);
        }
        powerMonitor.on('lock-screen', () => {
            lockedAt = Date.now();
        });
        powerMonitor.on('unlock-screen', () => {
            if (!lockedAt || Date.now() - lockedAt >= AWAY) {
                void show('today', true);
            }
            lockedAt = 0;
        });
        powerMonitor.on('resume', () => void show('today', true));
        if (settings().wakeWord) {
            startWake();
        }
        loadStartApps();
        watchExtension();
        setInterval(checkReminders, 20000);
        checkReminders();
        // Started at sign-in it counts as opening the laptop; started by hand it shows at once.
        win.webContents.once('did-finish-load', () => void show('today', args.includes('--login')));
        // For a quick check that it starts cleanly: --exit-after 8000.
        if (args.includes('--exit-after')) {
            setTimeout(() => app.quit(), Number(args[args.indexOf('--exit-after') + 1]) || 5000);
        }
    });
    app.on('will-quit', () => (globalShortcut.unregisterAll(), stopWake()));
    app.on('window-all-closed', (e) => e.preventDefault());
}
