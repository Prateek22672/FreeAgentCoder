'use strict';

/**
 * Fyx on the desktop. A small card slides in at the top right when the laptop opens (sign-in, waking from sleep,
 * unlocking after a while): what was finished since yesterday, a task left paused, projects with uncommitted work,
 * and the person's to-dos, with "Anything to add?" to type or speak into. Ctrl+Alt+Space opens it as a bar from
 * anywhere. Work goes to FreeAgentCoder in VS Code through a vscode:// link carrying a secret only this app and the
 * extension know; everything else stays on this computer.
 */

const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, powerMonitor, safeStorage, screen, session, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildToday } = require('./lib/today');
const { interpret } = require('./lib/commands');

const DIR = path.join(os.homedir(), '.freeagentcoder');
const FILES = { today: path.join(DIR, 'today.json'), todos: path.join(DIR, 'todos.json'), settings: path.join(DIR, 'desktop.json'), key: path.join(DIR, 'link.key') };
const EXTENSION = 'PrateekKoratala.freeagentcoder';
const SHORTCUT = 'Control+Alt+Space';
const WIDTH = 404;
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

let win;
let tray;
let lockedAt = 0;
let shortcutOk = false;
/** The "Hey Fyx" listener: Windows' own offline recognizer, run only while the person has it on. */
let wake;
let wakeState = 'off';
let lastWake = 0;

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
    return { showOnOpen: true, startAtLogin: true, wakeWord: false, lastShownAt: 0, ...readJson(FILES.settings, {}) };
}

function saveSettings(patch) {
    const next = { ...settings(), ...patch };
    writeJson(FILES.settings, next);
    return next;
}

/** The folder the extension writes to, and the secret only this app and the extension read. */
function prepare() {
    fs.mkdirSync(DIR, { recursive: true });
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
            { id: 'd2', text: 'Record the 15-second Fyx demo', done: false, at: now - 3 * h },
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
        return { ...buildToday({ ...DEMO_DATA(now), now }), voice: true };
    }
    const snapshot = readJson(FILES.today, undefined);
    const todos = readJson(FILES.todos, []);
    const folders = (snapshot?.projects || []).slice(0, 3).map((p) => p.folder);
    const git = (await Promise.all(folders.map(gitState))).filter(Boolean);
    const user = (await run('git', ['config', '--global', 'user.name'])).trim() || os.userInfo().username;
    return { ...buildToday({ snapshot, todos, git, user, now }), voice: !!groqKey(), linked: !!snapshot };
}

function todos() {
    return readJson(FILES.todos, []);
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
    const key = groqKey();
    if (!key) {
        return { error: 'no-key' };
    }
    try {
        const form = new FormData();
        form.append('file', new Blob([Buffer.from(bytes)], { type }), name);
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'json');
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

function startWake() {
    if (wake || process.platform !== 'win32') {
        return;
    }
    wakeState = 'starting';
    const script = path.join(__dirname, 'scripts', 'wake.ps1');
    wake = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
    let buffered = '';
    wake.stdout.on('data', (chunk) => {
        buffered += chunk.toString();
        const lines = buffered.split(/\r?\n/);
        buffered = lines.pop();
        for (const line of lines) {
            if (line.startsWith('READY')) {
                wakeState = 'listening';
            } else if (line.startsWith('ERROR')) {
                wakeState = line.slice(6).trim() || 'error';
            } else if (line.startsWith('WAKE') && Date.now() - lastWake > 4000) {
                lastWake = Date.now();
                void show('bar', false, true);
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

/** Hands a request to FreeAgentCoder in VS Code; with a folder, VS Code opens that project for it. */
function toVsCode(text, folder) {
    const key = fs.existsSync(FILES.key) ? fs.readFileSync(FILES.key, 'utf8').trim() : '';
    const params = new URLSearchParams({ q: text });
    if (folder) {
        params.set('folder', folder);
    }
    if (key) {
        params.set('k', key);
    }
    return shell.openExternal(`vscode://${EXTENSION}/ask?${params.toString()}`);
}

function openFolder(folder) {
    return shell.openExternal(`vscode://file/${folder.replace(/\\/g, '/')}`);
}

/** The FreeAgentCoder mark (two corners round a square) for the tray, drawn here so the app ships no image files. */
function markIcon() {
    const size = 32;
    const px = Buffer.alloc(size * size * 4);
    const put = (x, y, [r, g, b]) => {
        const i = (y * size + x) * 4;
        px[i] = b;
        px[i + 1] = g;
        px[i + 2] = r;
        px[i + 3] = 255;
    };
    const orange = [255, 122, 26];
    const light = [240, 240, 240];
    for (let i = 2; i < 14; i++) {
        for (let t = 0; t < 3; t++) {
            put(i, 2 + t, orange);
            put(2 + t, i, orange);
            put(size - 1 - i, size - 3 - t, orange);
            put(size - 3 - t, size - 1 - i, orange);
        }
    }
    for (let y = 11; y < 21; y++) {
        for (let x = 11; x < 21; x++) {
            put(x, y, light);
        }
    }
    return nativeImage.createFromBitmap(px, { width: size, height: size });
}

function place(height) {
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    win.setBounds({ x: area.x + area.width - WIDTH - MARGIN + 14, y: area.y + MARGIN - 14, width: WIDTH, height: Math.min(Math.max(height, 120), area.height - MARGIN) });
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

async function show(mode, auto = false, listen = false) {
    const now = Date.now();
    const s = settings();
    if (auto && (!s.showOnOpen || now - (s.lastShownAt || 0) < QUIET)) {
        return;
    }
    saveSettings({ lastShownAt: now });
    place(560);
    win.webContents.send('fyx:open', { mode, auto, listen, data: await today(), shortcut: shortcutOk ? 'Ctrl+Alt+Space' : '' });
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

function setLogin(on) {
    // Run as "electron <app folder> --login" while not packaged, and as the app itself once it is.
    const options = app.isPackaged ? { openAtLogin: on, args: ['--login'] } : { openAtLogin: on, path: process.execPath, args: [path.resolve(__dirname), '--login'] };
    app.setLoginItemSettings(options);
}

function buildTray() {
    tray = new Tray(markIcon());
    tray.setToolTip(shortcutOk ? 'Fyx · Ctrl+Alt+Space' : 'Fyx');
    const menu = () =>
        Menu.buildFromTemplate([
            { label: "Today's card", click: () => show('today') },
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
    ipcMain.handle('fyx:removeTodo', (_e, id) => (saveTodos(todos().filter((t) => t.id !== id)), true));
    // fallback 'todo': on the card, a line that is not a command is a to-do; in the bar, it is work for FreeAgentCoder.
    ipcMain.handle('fyx:command', async (_e, text, fallback) => {
        const data = await today();
        let action = interpret(text, data.projects);
        if (fallback === 'todo' && action.type === 'vscode' && !action.folder) {
            action = { type: 'todo', text: String(text).trim().replace(/[.!?]+$/, '') };
        }
        switch (action.type) {
            case 'todo': {
                const list = todos();
                saveTodos([...list, { id: crypto.randomUUID(), text: action.text, done: false, at: Date.now() }]);
                return { done: `Added to your to-dos: ${action.text}`, refresh: true };
            }
            case 'open':
                await openFolder(action.project.folder);
                return { done: `Opening ${action.project.name} in VS Code`, close: true };
            case 'search':
                await shell.openExternal(`https://www.google.com/search?q=${encodeURIComponent(action.query)}`);
                return { done: `Searching the web for ${action.query}`, close: true };
            case 'vscode':
                await toVsCode(action.text, action.folder);
                return { done: action.folder ? 'Sent to FreeAgentCoder in that project' : 'Sent to FreeAgentCoder in VS Code', close: true };
            default:
                return { done: '' };
        }
    });
    ipcMain.handle('fyx:toVsCode', async (_e, { text, folder }) => (await toVsCode(String(text), folder ? String(folder) : undefined), true));
    ipcMain.handle('fyx:openFolder', async (_e, folder) => (await openFolder(String(folder)), true));
    ipcMain.handle('fyx:settings', () => ({ showOnOpen: settings().showOnOpen, startAtLogin: settings().startAtLogin, wakeWord: settings().wakeWord, wakeState, windows: process.platform === 'win32', voice: !!groqKey(), canEncrypt: canEncrypt() }));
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

// A snapshot or a voice test runs beside the real app without waking it.
if (VOICE_TEST) {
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
            app.setAppUserModelId('com.codeloft.fyx');
        }
        session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'media'));
        createWindow();
        wireIpc();
        if (SNAPSHOT) {
            win.webContents.once('did-finish-load', async () => {
                place(560);
                win.webContents.send('fyx:open', { mode: SNAP_MODE, auto: false, data: await today(), shortcut: 'Ctrl+Alt+Space' });
            });
            return;
        }
        prepare();
        shortcutOk = globalShortcut.register(SHORTCUT, () => (win.isVisible() && win.isFocused() ? hide() : show('bar')));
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
