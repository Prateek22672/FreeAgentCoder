'use strict';

/**
 * Fyx on the desktop. A small card slides in at the top right when the laptop opens (sign-in, waking from sleep,
 * unlocking after a while): what was finished since yesterday, a task left paused, projects with uncommitted work,
 * and the person's to-dos, with "Anything to add?" to type or speak into. Ctrl+Alt+Space opens it as a bar from
 * anywhere. Work goes to FreeAgentCoder in VS Code through files signed with a secret only this app and the
 * extension know; everything else stays on this computer.
 */

const { app, BrowserWindow, clipboard, Menu, Notification, Tray, crashReporter, desktopCapturer, globalShortcut, ipcMain, nativeImage, powerMonitor, safeStorage, systemPreferences, screen, session, shell } = require('electron');
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildToday, firstName, settleAgentTodos } = require('./lib/today');
const voice = require('./lib/voice');
const say = require('./lib/say');
const cloud = require('./lib/cloud-voice');
const { helloLine } = require('./lib/greet');
const { dueAt, firstGood, messages, offlinePlan, parsePlan, plainMailQuestion, quickPlan, wantsTheMailItself, withoutStrayCoding } = require('./lib/brain');
const { whatsOn, whatsOnPlan, whatsOnQuestion } = require('./lib/whatsOn');
const { APP_PASSWORDS_PAGE, checkAccount, composeUrl, gmailLink, listMail, mailProblem, readMail, searchMail, validAddress, whatsappUrl, calendarUrl, remindAt } = require('./lib/mail');
const { rankMails, mailBrief, mailFacts, mainPoint, nameOf, senseMail } = require('./lib/mailSense');
const { topicWords, teach: teachExample, taughtFor } = require('./lib/mailTeach');
const { createUpdater } = require('./lib/update');
const { paletteFromPixels } = require('./lib/wallColors');
const { appKind, decide, dueSoon } = require('./lib/decide');
const { jobSig, planJobs, jobsToShow, didToday, jobsLine } = require('./lib/jobs');
const { momentNow, afterAnswer, trimSeen } = require('./lib/moments');
const { watchMedia } = require('./lib/media');
const { routeKey, combineDead, usesInputMethod, packetText } = require('./lib/passive');
const { captureSupport, captureStatus, floatHidden } = require('./lib/capture');
process.on('exit', () => {
    desk.unhookKeyboard();
    desk.unhookMouse();
    desk.unwatchForeground();
});
const { askLine, doneLine, heardNothing, needsYes, asksAboutTask, taskAnswer } = require('./lib/agent');
const { todoWhen } = require('./lib/todoWhen');
const { kindWords, mailMeant } = require('./lib/notForMe');
const { findApp } = require('./lib/apps');
const { readSharedKeys } = require('./lib/keys');
const desk = require('./lib/desk');
const { pickContrast, pointsAround: contrastPoints } = require('./lib/contrast');
const { readLive, pickAgent, currentTask, lastWindow, taskKey, COMPANION_AWAY_MS, COMPANION_LONG_MS } = require('./lib/live');
const { awayFor, BAR, PAD, buttonBox, buttonBounds, snapPlace, openBounds } = require('./lib/float');
const place_ = require('./lib/place');
const log = require('./lib/log');
const { createGuard } = require('./lib/guard');
const { sendCommand, sweepOld, takeAsks } = require('./lib/inbox');
const { version: VERSION } = require('./package.json');

/** Only `npm run test:ui` sets this: the real app, in a folder of its own. */
const TEST_HOME = process.env.FYX_TEST_HOME || '';
if (TEST_HOME) {
    app.setPath('userData', path.join(TEST_HOME, 'app'));
}
const DIR = TEST_HOME || path.join(os.homedir(), '.freeagentcoder');
const FILES = { chat: path.join(DIR, 'fyx-chat.json'), live: path.join(DIR, 'live'), inbox: path.join(DIR, 'inbox'), usage: path.join(DIR, 'fyx-usage.json'), today: path.join(DIR, 'today.json'), todos: path.join(DIR, 'todos.json'), settings: path.join(DIR, 'desktop.json'), key: path.join(DIR, 'link.key'), shots: path.join(DIR, 'shots'), asks: path.join(DIR, 'asks'), jobs: path.join(DIR, 'fyx-jobs.json') };
const IS_MAC = process.platform === 'darwin';
// Fyx for Linux is an AppImage, and Ubuntu 24.04 and later stop an AppImage's Chromium sandbox from starting, so Fyx
// would never open there. Fyx shows only its own pages (nothing from the web), so it runs without that sandbox (30 Nov 2026).
if (process.platform === 'linux' && process.env.APPIMAGE) {
    app.commandLine.appendSwitch('no-sandbox');
}
const SHORTCUT = 'Control+Alt+Space';
/** Show it: grab part of the screen for FreeAgentCoder. */
const SHOW_SHORTCUT = 'Control+Alt+S';
/** The card is 376 wide; the window adds 4 on each side for its edge, and no room for a shadow (it showed as a frame). */
const WIDTH = 384;
const PILL_WIDTH = 468;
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
/** --say-test "<words>" <out.wav>: says them with the chosen voice (--engine kokoro|groq|gemini) and writes the sound. */
const SAY_TEST = args.includes('--say-test') ? args[args.indexOf('--say-test') + 1] : '';
/** --brain-test "<request>": prints the plan Fyx would make for it, and does nothing. */
const BRAIN_TEST = args.includes('--brain-test') ? args[args.indexOf('--brain-test') + 1] : '';

/**
 * --companion --parent <pid>: Fyx beside VS Code for someone without the full app (the owner's call, 6 Nov): a portable
 * copy FreeAgentCoder starts, with nothing installed and nothing started with Windows. Only the agent's card runs: the
 * task's progress, its OK and how it ended, over whatever app is in front (the one Fyx piece that floats over apps). It
 * quits when every VS Code window that started it has closed. It never writes Fyx's heartbeat or where its program is,
 * so FreeAgentCoder never takes it for the installed app.
 */
const COMPANION = args.includes('--companion');
// Its own app data, so its one-at-a-time lock is its own too. Sharing the full app's, a Fyx installed while it ran could
// not open at all: pressed, it found "Fyx" already running and quit without a word (the owner, 22 Nov: "installed and
// sat there"). The full app starting is its cue to go (see startCompanion).
if (COMPANION && !TEST_HOME) {
    app.setPath('userData', path.join(app.getPath('appData'), 'Fyx Companion'));
}
const COMPANION_ALIVE = 'fyx-companion-alive';
/** FreeAgentCoder's "Turn off": this file, written after the pill started, closes it. */
const COMPANION_STOP = 'fyx-companion-stop';
/** The person closed it (its orb's ×, its menu or the tray): FreeAgentCoder does not start it again until VS Code does. */
const COMPANION_CLOSED = 'fyx-companion-closed';
function closeCompanion(where) {
    log.note(`companion closed from its ${where}`);
    try {
        fs.writeFileSync(path.join(DIR, COMPANION_CLOSED), String(Date.now()));
    } catch {
        // It may come back with the next task.
    }
    quittingQuietly = true;
    app.quit();
}
/**
 * Its first seconds: a pill that says it is there and what it does, even with VS Code in front. Before 0.8.24 it started
 * as a tray icon only, and a person who pressed "Try it beside VS Code" saw nothing at all (the owner, 22 Nov).
 */
// "Beta" is said on Fyx's card in FreeAgentCoder only (the owner, 22 Nov).
const COMPANION_HELLO = { task: 'Fyx is beside VS Code', state: 'hello', line: 'It follows your task over any app.' };
const HELLO_MS = 12_000;
let helloUntil = 0;

/** The VS Code windows (their extension hosts) the companion follows; it quits when none is left. */
const companionParents = new Set();
function parentIn(argv) {
    const i = argv.indexOf('--parent');
    const pid = i >= 0 ? Number(argv[i + 1]) : 0;
    return Number.isInteger(pid) && pid > 0 ? pid : 0;
}

function startCompanion() {
    const first = parentIn(args);
    if (first) {
        companionParents.add(first);
    }
    const beat = () => {
        try {
            fs.writeFileSync(path.join(DIR, COMPANION_ALIVE), String(Date.now()));
        } catch {
            // Written again in 30 seconds.
        }
    };
    beat();
    setInterval(beat, 30_000);
    helloUntil = Date.now() + HELLO_MS;
    const started = Date.now();
    setInterval(() => {
        // Turned off in FreeAgentCoder: a stop file newer than this start.
        try {
            if (fs.statSync(path.join(DIR, COMPANION_STOP)).mtimeMs > started) {
                quittingQuietly = true;
                app.quit();
                return;
            }
        } catch {
            // No stop asked for.
        }
        // The full Fyx started after it (its own heartbeat, newer than this start): it does all this and more, so the
        // companion goes, and the person never has two of them.
        try {
            const beat = Number(fs.readFileSync(path.join(DIR, 'fyx-alive'), 'utf8'));
            if (beat > started && Date.now() - beat < 90_000) {
                log.note('the full Fyx started: the companion hands over');
                quittingQuietly = true;
                app.quit();
                return;
            }
        } catch {
            // The full app is not running.
        }
        for (const pid of companionParents) {
            try {
                process.kill(pid, 0);
            } catch {
                companionParents.delete(pid);
            }
        }
        if (!companionParents.size) {
            quittingQuietly = true;
            app.quit();
        }
    }, 3000);
    // Only a way to close it: everything else is the full app's.
    tray = new Tray(markIcon());
    tray.setToolTip('Fyx beside VS Code');
    tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'Fyx beside VS Code', enabled: false },
        { type: 'separator' },
        { label: 'Close Fyx (back when VS Code starts again)', click: () => closeCompanion('tray') },
    ]));
    setInterval(() => void followAgent(), 2000);
    // Between its pills, Fyx stays as its floating orb (its ring shows the agent's state; drag it, it tucks to the edge)
    // until the person closes it: before, the hello came and went and nothing was left (the owner, 22 Nov).
    createFloat();
    app.on('will-quit', () => {
        try {
            fs.unlinkSync(path.join(DIR, COMPANION_ALIVE));
        } catch {
            // Already gone.
        }
    });
}

/** A file another program runs: PowerShell cannot look inside the app's archive, so these are kept beside it. */
const outsideApp = (file) => file.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

let win;
let tray;
let lockedAt = 0;
let shortcutOk = false;
let showShortcutOk = false;
/** "Control+Alt+Space" as people write it: "Ctrl+Alt+Space". */
const keyText = (accel) => String(accel || '').replace(/Control/g, 'Ctrl').replace(/CommandOrControl/g, 'Ctrl').replace(/Super|Meta/g, 'Win');
const barKeys = () => (shortcutOk ? keyText(settings().keys?.bar || SHORTCUT) : '');
const showKeys = () => (showShortcutOk ? keyText(settings().keys?.show || SHOW_SHORTCUT) : '');

/** Registers both shortcuts from the settings; a pair another app holds falls back to the default for that one. */
function registerKeys() {
    globalShortcut.unregisterAll();
    const keys = settings().keys || {};
    const onBar = () => shortcutPressed();
    shortcutOk = globalShortcut.register(keys.bar || SHORTCUT, onBar) || (keys.bar !== SHORTCUT && globalShortcut.register(SHORTCUT, onBar) && (saveSettings({ keys: { ...keys, bar: SHORTCUT } }), true));
    showShortcutOk = globalShortcut.register(keys.show || SHOW_SHORTCUT, () => void startCapture());
}

/** A new shortcut for one of the two: refused (the old one kept) when it is not a usable key or another app has it. */
function setKey(which, accel) {
    const keys = { bar: SHORTCUT, show: SHOW_SHORTCUT, ...(settings().keys || {}) };
    const clean = String(accel || '');
    if (!['bar', 'show'].includes(which) || !/^(?:(?:Control|Alt|Shift|Super)\+){1,3}(?:[A-Z0-9]|F\d{1,2}|Space|Up|Down|Left|Right|Enter|Tab|Home|End|PageUp|PageDown|Insert|Delete)$/.test(clean)) {
        return { ok: false, text: 'Use Ctrl, Alt or Shift with a letter, a number, Space or an F key.' };
    }
    const other = which === 'bar' ? keys.show : keys.bar;
    if (clean === other) {
        return { ok: false, text: 'The other Fyx shortcut already uses those keys.' };
    }
    globalShortcut.unregisterAll();
    const test = globalShortcut.register(clean, () => {});
    globalShortcut.unregisterAll();
    if (!test) {
        registerKeys();
        return { ok: false, text: `${keyText(clean)} is taken by another app. Try another.` };
    }
    saveSettings({ keys: { ...keys, [which]: clean } });
    registerKeys();
    buildTrayMenuSoon();
    noteUsage();
    return { ok: true, text: `${which === 'bar' ? 'Open Fyx' : 'Show it'}: ${keyText(clean)}.` };
}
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
    return {
        showOnOpen: true, startAtLogin: true, wakeWord: false, wakeThreshold: 0.6, target: 'desktop', theme: 'standard',
        agentCard: 'always', face: 'auto', widgetOpacity: 85, keys: { bar: 'Control+Alt+Space', show: 'Control+Alt+S' }, talk: false, talkAsked: false, voiceMode: 'auto', setupDone: false, voice: 'af_heart', speaker: 'kokoro', groqVoice: 'hannah', geminiVoice: 'Sulafat',
        widget: true, widgetSize: 'm', widgetLook: 'classic', accent: 'auto', widgetMin: false, widgetHiddenUntil: 0,
        float: true, floatStyle: 'island', floatSize: 'm', floatColor: 'material', floatOpacity: 70, floatHiddenUntil: 0, floatPos: { edge: 'right', y: 0.4 }, floatTuck: true,
        // Kept out of screenshots, recordings and screen sharing (0.8.42): on unless the person turns it off.
        captureHide: true,
        lastShownAt: 0, ...readJson(FILES.settings, {}),
    };
}

function saveSettings(patch) {
    const next = { ...settings(), ...patch };
    writeJson(FILES.settings, next);
    return next;
}

/**
 * Counts for FreeAgentCoder's anonymous report: the days Fyx ran and was used, whether the widget is kept, and how
 * often each way in was used. Fyx sends nothing itself; the extension adds these numbers to its report only if the
 * person said yes to anonymous counts (see freeagentcoder/src/telemetry). Never words, to-dos or window titles.
 */
function noteUsage(counts = {}) {
    if (DEMO || SNAPSHOT) {
        return;
    }
    const u = readJson(FILES.usage, {});
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // Where the installed app lives: never the pill's (it runs from a temporary copy, and FreeAgentCoder read that path as
    // the full app installed, hid the pill and said "Installed, not running", 22 Nov).
    const next = { v: 1, since: u.since || Date.now(), version: VERSION, seen: Date.now(), exe: app.isPackaged && !COMPANION ? process.execPath : u.exe, widget: settings().widget === true, float: settings().float === true, keys: { bar: keyText(settings().keys?.bar || SHORTCUT), show: keyText(settings().keys?.show || SHOW_SHORTCUT) } };
    next.ran = [...new Set([...(Array.isArray(u.ran) ? u.ran : []), day])].slice(-30);
    const usedNow = ['asks', 'voice', 'showIt', 'doIt', 'agentUsed', 'floatOpens', 'jobsOk', 'momentsOk'].some((k) => counts[k]);
    next.used = [...new Set([...(Array.isArray(u.used) ? u.used : []), ...(usedNow ? [day] : [])])].slice(-30);
    for (const k of ['asks', 'voice', 'showIt', 'doIt', 'agentShown', 'agentUsed', 'agentClosed', 'floatOpens', 'jobsAuto', 'jobsOk', 'momentsOk']) {
        next[k] = (Number(u[k]) || 0) + (counts[k] || 0);
    }
    try {
        writeJson(FILES.usage, next);
    } catch {
        // Counting never stops Fyx.
    }
}

const ALIVE = path.join(DIR, 'fyx-alive');

function alive() {
    try {
        fs.writeFileSync(ALIVE, String(Date.now()));
    } catch {
        // The folder was removed while Fyx runs: made again at the next start.
    }
}

/** The folder the extension writes to, and the secret only this app and the extension read. */
function prepare() {
    fs.mkdirSync(DIR, { recursive: true });
    // 0.2: "Hey Fyx" is on only after its setup has heard the person's voice, so one switched on before starts off.
    if ((settings().settingsVersion || 1) < 2) {
        saveSettings({ settingsVersion: 2, wakeWord: false });
    }
    // 0.6: the widget sits in a corner, above other windows, instead of anywhere it was dragged.
    if (settings().settingsVersion < 3) {
        saveSettings({ settingsVersion: 3, widgetBounds: undefined });
    }
    // 0.6.1: the widget is on unless the person turns it off (it started off, and looked missing).
    if (settings().settingsVersion < 4) {
        saveSettings({ settingsVersion: 4, widget: true, widgetMin: false, widgetHiddenUntil: 0 });
    }
    // 0.7: the plain looks come first; the gradient looks are a choice now.
    if (settings().settingsVersion < 5) {
        saveSettings({ settingsVersion: 5, widgetLook: 'paper' });
    }
    // 0.7.1: it asks before it talks out loud, and everyone goes through the short setup once.
    if (settings().settingsVersion < 6) {
        saveSettings({ settingsVersion: 6, talk: false, talkAsked: false, setupDone: false });
    }
    // 0.7.4: one standard look, Classic, with Studio and Night beside it.
    if (settings().settingsVersion < 8 && settings().settingsVersion >= 7) {
        saveSettings({ settingsVersion: 8, widgetLook: 'classic', accent: 'auto' });
    }
    // 0.7.2: a surface and one accent of the person's own, and slightly see-through until it is used.
    if (settings().settingsVersion < 7) {
        const s = settings();
        saveSettings({
            settingsVersion: 8, widgetLook: 'classic', accent: 'auto',
            floatColor: ['lime', 'pink', 'violet'].includes(s.floatColor) ? 'accent' : s.floatColor, floatOpacity: 70, widgetOpacity: 85,
        });
    }
    // 0.8.1: the floating button shows the sphere, as the widget does. The logo is a choice in Settings.
    if (settings().settingsVersion < 9) {
        saveSettings({ settingsVersion: 9, floatColor: 'fyx' });
    }
    // 0.8.25: Material's button over the apps, and on the Material look Material's face too, for whoever still had the
    // sphere that came as the default (the owner, 22 Nov). Both stay a choice in Settings.
    if (settings().settingsVersion < 10) {
        const s = settings();
        saveSettings({ settingsVersion: 10, floatColor: s.floatColor === 'fyx' ? 'material' : s.floatColor, face: s.face === 'sphere' ? 'auto' : s.face });
    }
    // 0.8.26: the widget stays open when an app is in front; folding every time felt like hide and seek (the owner, 23
    // Nov). Folding stays a choice in the widget's menu.
    if (settings().settingsVersion < 11) {
        saveSettings({ settingsVersion: 11, widgetFolds: false });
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

let gitNameAsked = false;
/** The newest today(), for what has to open at once. */
let lastToday = null;
let lastTodayAt = 0;
const GIT_KEEP = 30 * 1000;
const gitSeen = new Map();

async function gitState(folder) {
    const seen = gitSeen.get(folder);
    if (seen && Date.now() - seen.at < GIT_KEEP) {
        return seen.state;
    }
    let state;
    if (fs.existsSync(path.join(folder, '.git'))) {
        const out = await run('git', ['status', '--porcelain=v1', '--branch'], folder);
        if (out) {
            const lines = out.split(/\r?\n/).filter(Boolean);
            const branch = /^## (?:No commits yet on )?([^.\s]+)/.exec(lines[0] || '')?.[1] || '';
            state = { folder, branch, changes: lines.filter((l) => !l.startsWith('##')).length };
        }
    }
    gitSeen.set(folder, { at: Date.now(), state });
    return state;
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
        user: 'Maya',
    };
};

/** The person's first name, as the card last found it (for how the voice says it). */
let knownName = '';

const WIDGET_LOOKS = new Set(['classic', 'studio', 'night', 'wallpaper', 'material']);
// Beside VS Code: Material 3, light or dark with the system (the owner, 22 Nov: "material design pills").
const widgetLook = (s = settings()) => (COMPANION ? 'material' : WIDGET_LOOKS.has(s.widgetLook) ? s.widgetLook : 'classic');
const SNAP_ACCENT = args.includes('--accent') ? args[args.indexOf('--accent') + 1] : 'auto';

async function today() {
    const now = Date.now();
    if (DEMO || SNAPSHOT) {
        knownName = 'Maya';
        // --mode widget-jobs / today-jobs: the jobs card as a morning would have it, to see it without real mail.
        const jobsDemo = SNAP_MODE.includes('jobs') ? { jobs: demoJobs(now), fyxDid: 2, decision: { top: 'jobs', order: ['jobs', 'now', 'projects'], line: null, hint: null } } : {};
        // --mode today-stack: a list like the owner's on 23 Nov, the same to-do three times and several overdue.
        const demo = DEMO_DATA(now);
        if (SNAP_MODE.includes('stack')) {
            const late = (text, hours) => ({ id: `s${text.length}${hours}`, text, done: false, at: now - 86_400_000, dueAt: now - hours * 3_600_000 });
            demo.todos = [...demo.todos, late('TCS CodeVita Season 14 (Application deadline today)', 3), late('TCS CodeVita Season 14 (Application deadline today)', 3), { ...late('TCS CodeVita Season 14 (Application deadline today)', 3), id: 'sx' }, late('PayPal AI Hackathon 2026 (Application deadline)', 5), { ...late('PayPal AI Hackathon 2026 (Application deadline)', 5), id: 'sy' }, late('Timer finished', 9), late('Submit the internship report', 26)];
        }
        return { ...jobsDemo, ...buildToday({ ...demo, now }), voice: SNAP_MODE !== 'widget-out', voiceFree: { left: SNAP_MODE === 'widget-out' ? 0 : 17, limit: 20 }, voiceMode: 'auto', keysHere: { own: '', groq: 0, gemini: 0 }, keysThere: { total: 10, groq: 3, gemini: 2 }, talkAsked: false, name: 'Maya', face: (args.includes('--face') && args[args.indexOf('--face') + 1]) || settings().face || 'auto', widgetOpacity: 100, talk: false, target: settings().target, theme: SNAP_THEME || 'classic', widgetTheme: SNAP_THEME || 'classic', widgetLook: SNAP_THEME || 'classic', accent: SNAP_ACCENT, float: true, showKeys: showKeys(), wake: settings().wakeWord, linked: SNAP_MODE !== 'widget-first', agentNow: demoNow() };
    }
    syncAgentTodos();
    const snapshot = readJson(FILES.today, undefined);
    const todos = readJson(FILES.todos, []);
    const folders = (snapshot?.projects || []).slice(0, 3).map((p) => p.folder);
    const git = (await Promise.all(folders.map(gitState))).filter(Boolean);
    const s0 = settings();
    // Their name in git hardly ever changes: asked once a session, and kept.
    let fromGit = s0.myName || gitNameAsked ? '' : (await run('git', ['config', '--global', 'user.name'])).trim();
    gitNameAsked = true;
    if (fromGit && fromGit !== s0.gitName) {
        saveSettings({ gitName: fromGit });
    }
    fromGit ||= s0.gitName || '';
    const user = s0.myName || fromGit || os.userInfo().username;
    knownName = firstName(user);
    const s = settings();
    const base = buildToday({ snapshot, todos, git, user, now });
    const agent = currentTask(readLive(FILES.live));
    const cards = mailCards();
    const jobLog = readJobs();
    const jobs = jobsToShow(jobLog, now);
    const fyxDid = didToday(jobLog, now);
    const decision = decide({ now, status: agent.status, mails: cards, todos: base.todos, projects: base.projects, front: frontKind, codingFor: codingSince ? now - codingSince : 0, widgets: chosenWidgets(s), use: s.cardUse || {}, skipped: skippedHints(), doneToday: base.counts.doneToday, jobs, fyxDid });
    lastToday = { ...base, decision, jobs, fyxDid, rsvp: rsvpOf(s), widgetFolds: s.widgetFolds === true, widgetMinStyle: s.widgetMinStyle === 'pill' ? 'pill' : 'island', mailCards: cards, voice: voiceRoute(s) !== 'none', voiceFree: { left: freeVoiceLeft(s), limit: FREE_VOICE }, voiceMode: s.voiceMode || 'auto', mailTop: mailTop().slice(0, 4), mailCount: mailCounts(), widgets: s.widgets, corners: s.corners === 'regular' ? 'regular' : 'round', wallPalette: widgetLook(s) === 'wallpaper' ? await wallColors() : undefined, tileUse: s.tileUse || {}, keysHere: keySource(), keysThere: snapshot?.keys, talkAsked: !!s.talkAsked, name: firstName(user), face: s.face || 'auto', widgetOpacity: s.widgetOpacity ?? 100, talk: !!s.talk, linked: !!snapshot, target: s.target, theme: widgetLook(s), widgetTheme: widgetLook(s), widgetLook: widgetLook(s), accent: s.accent || 'auto', float: s.float, showKeys: showKeys(), wake: s.wakeWord, agentNow: currentTask(readLive(FILES.live)) };
    lastTodayAt = Date.now();
    return lastToday;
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
                        const note = new Notification({ silent: true, title: t.done ? 'FreeAgentCoder finished it' : 'FreeAgentCoder stopped', body: t.text });
                        note.on('click', () => void show('today'));
                        note.show();
                    }
                }
                refreshSoon();
            }, 400);
        });
    } catch {
        // Without watching, the card still catches up each time it opens.
    }
}

function saveTodos(list) {
    if (!DEMO && !SNAPSHOT) {
        writeJson(FILES.todos, list.slice(-200));
        refreshSoon();
    }
}

/** The card and the widget redraw from the same to-dos: a change in one shows in the other. */
let refreshTimer;
function refreshSoon() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
        for (const w of [win, widget]) {
            if (w && !w.isDestroyed() && w.isVisible()) {
                w.webContents.send('fyx:refresh');
            }
        }
    }, 150);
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

const SITE_URL = 'https://brain-rho-roan.vercel.app';
const GROQ_KEYS_PAGE = 'https://console.groq.com/keys';
/** Voice with no key of your own, a day. The site keeps the real count (apps/brain/lib/fyxVoice.ts). */
const FREE_VOICE = 20;

const dayNow = () => new Date().toISOString().slice(0, 10);

function freeVoiceLeft(s = settings()) {
    return Math.max(0, FREE_VOICE - (s.freeVoice?.day === dayNow() ? s.freeVoice.used : 0));
}

/** A random id for the free allowance, so a day can be counted. It says nothing about the person. */
function installToken() {
    let id = settings().voiceId;
    if (!id) {
        id = crypto.randomUUID();
        saveSettings({ voiceId: id });
    }
    return `fact_${id}`;
}

/**
 * Where voice goes now. A key pasted here always goes first. Otherwise the person's choice: their FreeAgentCoder keys
 * ('keys'), the free allowance only ('free'), or the free allowance and then their keys when it runs out ('auto').
 */
function voiceRoute(s = settings()) {
    const shared = sharedKeys().some((k) => k.provider === 'groq');
    if (groqKey() || (s.voiceMode === 'keys' && shared)) {
        return 'keys';
    }
    if (freeVoiceLeft(s) > 0) {
        return 'free';
    }
    return s.voiceMode !== 'free' && shared ? 'keys' : 'none';
}

async function transcribeFree(bytes, type, name) {
    try {
        const form = new FormData();
        form.append('file', new Blob([Buffer.from(bytes)], { type }), name);
        form.append('prompt', speechHints().join(', '));
        const res = await fetch(`${SITE_URL}/api/trial/v1/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${installToken()}` }, body: form, signal: AbortSignal.timeout(20000) });
        const body = await res.json().catch(() => ({}));
        if (res.status === 429) {
            saveSettings({ freeVoice: { day: dayNow(), used: FREE_VOICE } });
            return { error: 'limit' };
        }
        if (!res.ok) {
            return { error: 'free-down' };
        }
        saveSettings({ freeVoice: { day: dayNow(), used: FREE_VOICE - (Number(body.left) || 0) } });
        return { text: String(body.text || '').trim() };
    } catch {
        return { error: 'free-down' };
    }
}

/** Speech to text: the free allowance or the person's own Groq key (Whisper, about 2,000 recordings a day free). */
async function transcribe(bytes, type = 'audio/webm', name = 'speech.webm') {
    const route = voiceRoute();
    if (route === 'none') {
        return { error: 'limit' };
    }
    if (route === 'free') {
        const free = await transcribeFree(bytes, type, name);
        // The free route is out of reach or spent: the person's keys carry on, if they said so.
        if (!free.error || settings().voiceMode === 'free' || !groqKeys().length) {
            return free;
        }
    }
    const keys = groqKeys();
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

const speechHints = () => ['Fyx', 'FreeAgentCoder', 'VS Code', ...projectsList().map((p) => p.name)];

async function transcribeWith(key, bytes, type, name) {
    try {
        const form = new FormData();
        form.append('file', new Blob([Buffer.from(bytes)], { type }), name);
        form.append('model', 'whisper-large-v3-turbo');
        form.append('response_format', 'verbose_json');
        // Names it would otherwise spell its own way ("fix", "free agent coder", "pack light").
        form.append('prompt', speechHints().join(', '));
        const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(20000) });
        if (!res.ok) {
            const detail = (await res.text().catch(() => '')).slice(0, 200);
            return { error: res.status === 401 ? 'The Groq key was refused. Check it in Settings.' : res.status === 429 ? "Groq's free limit is reached for now. Try again soon." : `Groq answered ${res.status}. ${detail}` };
        }
        const body = await res.json();
        // Its own word on whether anyone spoke.
        const segments = Array.isArray(body.segments) ? body.segments : [];
        if (segments.length && segments.every((s) => Number(s.no_speech_prob) > 0.6)) {
            return { text: '' };
        }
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
    const script = outsideApp(path.join(__dirname, 'scripts', 'wake.ps1'));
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
                    void openBox({ hear: true });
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

/** On a Mac, the apps are what is in the Applications folders. Finder is the file explorer people ask for. */
function loadMacApps() {
    const folders = ['/Applications', '/System/Applications', '/System/Applications/Utilities', path.join(os.homedir(), 'Applications')];
    const found = folders.flatMap((folder) => {
        try {
            return fs.readdirSync(folder).filter((f) => f.endsWith('.app')).map((f) => ({ Name: f.slice(0, -4), AppID: path.join(folder, f) }));
        } catch {
            return [];
        }
    });
    startApps = [...found, { Name: 'Finder', AppID: '/System/Library/CoreServices/Finder.app' }, { Name: 'File Explorer', AppID: '/System/Library/CoreServices/Finder.app' }];
}

const appNamed = (name) => findApp(name, startApps, { windowsApps: !IS_MAC });

function loadStartApps() {
    if (IS_MAC) {
        loadMacApps();
        return;
    }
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
    const target = appNamed(name);
    if (!target) {
        return { ok: false, text: `I couldn't find an app called ${name} on this computer.` };
    }
    if (target.kind === 'uri') {
        await shell.openExternal(target.value);
    } else if (IS_MAC) {
        spawn('open', ['-a', target.value], { detached: true, stdio: 'ignore' }).unref();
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

// ---- Mail: read in the card, written in the card and sent by the person in Gmail or WhatsApp (see lib/mail.js) ----
function mailAccount() {
    const saved = settings().mail;
    if (!saved?.user || !saved?.secret || !canEncrypt()) {
        return null;
    }
    try {
        return { user: saved.user, password: safeStorage.decryptString(Buffer.from(saved.secret, 'base64')) };
    } catch {
        return null;
    }
}

// What is known about the mail: in this program's memory only, and only a few words of it ever reach a page.
const MAIL_EVERY = 5 * 60 * 1000;
let mailKnown = [];
let mailWatcher;
let lastReadLinks = new Set();
// The mail the last answer was about, so "read more" means that one. Only its number is kept.
let briefOf = { uid: 0, at: 0 };

const mailRow = ({ mail, sense }) => ({ uid: mail.uid, from: nameOf(mail), subject: mail.subject, unread: mail.unread, at: mail.at, gmailId: mail.gmailId, ...sense });

/** What the person said about a sender is kept only as a scrambled mark: who writes to them is not written down anywhere. */
function senderMark(address) {
    let s = settings();
    if (!s.mailSalt) {
        saveSettings({ mailSalt: crypto.randomUUID() });
        s = settings();
    }
    return crypto.createHash('sha256').update(`${s.mailSalt}:${String(address || '').toLowerCase()}`).digest('hex').slice(0, 24);
}

/** A subject's topic words, each kept only as a salted mark, as the sender is. */
function wordMarks(subject, salt = settings().mailSalt) {
    return topicWords(subject).map((w) => crypto.createHash('sha256').update(`${salt}:w:${w}`).digest('hex').slice(0, 10));
}

/** What the person taught about mail like this one: by this sender and topic it decides, by sender only it leans. */
function taughtOf(mail) {
    const sender = senderMark(mail.address);
    const s = settings();
    return taughtFor(s.mailTopics, sender, wordMarks(mail.subject, s.mailSalt), (s.mailTaught || {})[sender] || 0);
}

/** Important mail with a card of its own: all of it until it is over or waved away, what came since they last looked marked new. */
/** A reminder about the same thing comes with the same subject: once it is not for them, neither is that. Kept only as a salted hash. */
function subjectMark(subject) {
    const s = settings();
    const clean = String(subject || '').toLowerCase().replace(/^(?:\s*(?:re|fwd?)\s*:\s*)+/, '').replace(/\s+/g, ' ').trim();
    return crypto.createHash('sha256').update(`${s.mailSalt}:subject:${clean}`).digest('hex').slice(0, 24);
}

/** The important mail the person has not put away ("done", "not mine") and whose day has not gone: the stack's, and the jobs'. */
function mailRowsShown(s = settings()) {
    const done = new Set(s.mailDone || []);
    const notMine = new Set(s.mailNotMine || []);
    return rankMails(mailKnown, Date.now(), taughtOf).filter(({ mail, sense }) => !done.has(mail.uid) && !notMine.has(subjectMark(mail.subject)) && sense.when !== 'over');
}

// ---- Fyx's daily jobs (lib/jobs.js): what it does each day from the mail, kept in fyx-jobs.json ----
const JOBS_KEPT = 21 * 24 * 60 * 60 * 1000;

function readJobs() {
    const log = readJson(FILES.jobs, { jobs: [] });
    return Array.isArray(log?.jobs) ? log.jobs : [];
}

function saveJobs(list) {
    if (DEMO || SNAPSHOT) {
        return;
    }
    const keep = Date.now() - JOBS_KEPT;
    writeJson(FILES.jobs, { v: 1, jobs: list.filter((j) => j.state === 'ready' || (j.made || 0) >= keep).slice(-200) });
}

/**
 * After each look at the mail and every ten minutes: new jobs are made once each. A date to keep goes on the list with
 * its reminder and an event coming up is got ready, by themselves; a reply waits for the person. The first jobs of a
 * morning say so once, in one notification (the owner's plan: at most three nudges a day, each with something to do).
 */
function runJobs() {
    if (DEMO || SNAPSHOT || COMPANION || !mailKnown.length) {
        return;
    }
    const now = Date.now();
    const list = readJobs();
    const fresh = planJobs({ now, rows: mailRowsShown(), todos: todos(), known: new Set(list.flatMap((j) => [j.id, jobSig(j.kind, j.title, j.at)])), me: knownName });
    if (!fresh.length) {
        return;
    }
    const added = [];
    for (const job of fresh) {
        const entry = { id: job.id, kind: job.kind, uid: job.uid, title: job.title, at: job.at, made: now, state: job.auto ? 'done' : 'ready' };
        if (job.kind === 'date') {
            const todo = { id: crypto.randomUUID(), text: job.todo.text, done: false, at: now, dueAt: job.todo.dueAt, allDay: job.todo.allDay, remindAt: job.todo.remindAt, reminded: job.todo.reminded, mail: job.uid, by: 'fyx' };
            added.push(todo);
            entry.todoId = todo.id;
        }
        if (job.pack) {
            entry.pack = job.pack;
        }
        if (job.draft) {
            entry.draft = job.draft;
        }
        list.push(entry);
    }
    if (added.length) {
        saveTodos([...todos(), ...added]);
    }
    saveJobs(list);
    noteUsage({ jobsAuto: fresh.filter((j) => j.auto).length });
    log.note(`jobs: ${fresh.map((j) => j.kind).join(', ')}`);
    refreshSoon();
    morningNote(fresh);
}

/** Once a morning, when Fyx has done something for the day: what, in a line, and a press opens it. */
function morningNote(fresh) {
    const now = new Date();
    const day = now.toDateString();
    if (now.getHours() < 5 || now.getHours() >= 12 || settings().jobsNoteDay === day || !Notification.isSupported() || TEST_HOME) {
        return;
    }
    const today = readJobs().filter((j) => (j.made || 0) >= new Date(day).getTime() && j.state !== 'undone');
    const line = jobsLine(today.length ? today : fresh);
    if (!line) {
        return;
    }
    saveSettings({ jobsNoteDay: day });
    const note = new Notification({ silent: true, title: 'Fyx got your morning ready', body: line });
    note.on('click', () => void show('today'));
    note.show();
}

/** The person on a job: take a to-do back, open what was got ready, check a reply. */
async function jobAct(action, id) {
    const list = readJobs();
    const job = list.find((j) => j.id === id);
    if (!job) {
        return { ok: false };
    }
    const mark = (state) => saveJobs(list.map((j) => (j.id === id ? { ...j, state, acted: Date.now() } : j)));
    if (action === 'undo') {
        if (job.todoId) {
            saveTodos(todos().filter((t) => t.id !== job.todoId));
        }
        mark('undone');
        refreshSoon();
        return { ok: true, text: 'Taken off your list.' };
    }
    if (action === 'dismiss') {
        mark('dismissed');
        refreshSoon();
        return { ok: true };
    }
    if (action === 'open') {
        noteUsage({ doIt: 1, jobsOk: 1 });
        mark('opened');
        await show('mail', false, false, { mail: { view: 'opening', uid: job.uid } });
        return { ok: true };
    }
    if (action === 'draft' && job.draft) {
        noteUsage({ doIt: 1, jobsOk: 1 });
        mark('opened');
        await show('mail', false, false, { mail: { view: 'draft', draft: { kind: 'mail', to: job.draft.to, subject: job.draft.subject, body: job.draft.body } } });
        return { ok: true };
    }
    return { ok: false };
}

function mailCards(s = settings()) {
    const opened = new Set(s.mailOpened || []);
    const since = s.mailLookedAt || Date.now() - 12 * 60 * 60 * 1000;
    return mailRowsShown(s).slice(0, 5).map((row) => ({
        ...mailRow(row),
        point: mainPoint(row.mail),
        isNew: !!row.mail.unread && (row.mail.at || 0) > since && !opened.has(row.mail.uid),
        // Sent to a whole list ("all students"): not taken for the person's own until they say so.
        bulk: !!row.mail.bulk,
    }));
}

/** What is in the big stack. Focus and the day have their own stacks beside it now. */
function chosenWidgets(s = settings()) {
    const chosen = (Array.isArray(s.widgets) ? s.widgets : []).filter((id) => id !== 'focus' && id !== 'today' && id !== 'breathe');
    return chosen.length ? chosen : ['now', 'mail', 'projects'];
}

// What the person is doing: only the kind of app in front, worked out here and kept nowhere.
let frontKind = 'other';
let codingSince = 0;
let codingLast = 0;
const hintsSkipped = new Map();
const HINT_REST = 3 * 60 * 60 * 1000;

function skippedHints() {
    const now = Date.now();
    const today = new Date(now).toDateString();
    const onceADay = Object.entries(settings().hintDone || {}).filter(([, day]) => day === today).map(([id]) => id);
    return new Set([...[...hintsSkipped].filter(([, until]) => until > now).map(([id]) => id), ...onceADay]);
}

function watchFront() {
    setInterval(() => {
        if (settings().noticeApp === false) {
            frontKind = 'other';
            codingSince = 0;
            return;
        }
        // Stepping away counts as a break.
        if (powerMonitor.getSystemIdleTime() > 5 * 60) {
            codingSince = 0;
            return;
        }
        const before = frontKind;
        const title = desk.frontTitle();
        // Fyx itself says nothing about what they are doing.
        if (title && !/^fyx\b/i.test(title)) {
            frontKind = appKind(title);
        }
        const now = Date.now();
        if (frontKind === 'coding') {
            codingSince ||= now;
            codingLast = now;
        } else if (codingSince && now - codingLast > 10 * 60 * 1000) {
            codingSince = 0;
        }
        if (frontKind !== before) {
            refreshSoon();
        }
    }, 20 * 1000);
}

/** A reminder an hour before what a mail says is on, once, and not in the middle of a call. */
function remindOfMail() {
    setInterval(() => {
        if (frontKind === 'meeting' || !mailKnown.length) {
            return;
        }
        const s = settings();
        const due = dueSoon(mailCards(s), s.mailNudged || []);
        if (!due.length) {
            return;
        }
        saveSettings({ mailNudged: [...(s.mailNudged || []), ...due.map((m) => `${m.uid}:${m.at}`)].slice(-100) });
        refreshSoon();
        if (Notification.isSupported() && !TEST_HOME) {
            const first = due[0];
            const note = new Notification({ silent: true, title: `In ${Math.max(1, Math.round((first.at - Date.now()) / 60000))} minutes`, body: first.subject });
            note.on('click', () => void show('mail', false, false, { mail: { view: 'opening', uid: first.uid } }));
            note.show();
        }
    }, 60 * 1000);
}

/** How much there is today: what matters, and the rest. */
function mailCounts() {
    if (!mailAccount()) {
        return { connected: false, important: 0, regular: 0 };
    }
    const today = new Date().toDateString();
    const fresh = mailKnown.filter((m) => m.unread && new Date(m.at || 0).toDateString() === today);
    const important = fresh.filter((m) => senseMail(m, Date.now(), taughtOf(m)).important).length;
    return { connected: true, important, regular: fresh.length - important };
}

/** The mails that matter right now, most pressing first. It changes as the day goes on, so it is worked out each time. */
function mailTop() {
    return rankMails(mailKnown, Date.now(), taughtOf).map(mailRow);
}

async function checkMail({ quiet = false } = {}) {
    const account = mailAccount();
    if (!account) {
        mailKnown = [];
        return false;
    }
    try {
        mailKnown = await listMail(account, { limit: 20, ...mailOptions() });
    } catch (error) {
        log.note(`mail check failed: ${error?.code === 'login' ? 'login refused' : 'no answer'}`);
        return false;
    }
    tellAboutMail(quiet);
    runJobs();
    refreshSoon();
    return true;
}

/**
 * "Any new mail?": it looks now, then says the main point. This stays between Fyx and the person: it is never in what a
 * model is told, in the conversation or anywhere else. Without an answer from the mail, undefined.
 */
/** How many mails to look back through for dates: an exam today was often announced a week ago. */
const WIDE_MAILS = 60;
const WIDE_KEEP = 10 * 60 * 1000;
const WIDE_WAIT = 3500;
let mailWide = [];
let mailWideAt = 0;
let mailWideGoing = null;

/** Goes further back than the latest few, without keeping anyone waiting: what is not back in time is ready for next time. */
async function mailForDates(account) {
    if (Date.now() - mailWideAt > WIDE_KEEP && !mailWideGoing) {
        mailWideGoing = listMail(account, { limit: WIDE_MAILS, ...mailOptions() }).then((list) => {
            mailWide = list;
            mailWideAt = Date.now();
        }).catch(() => undefined).finally(() => {
            mailWideGoing = null;
        });
    }
    if (mailWideGoing) {
        await Promise.race([mailWideGoing, new Promise((resolve) => setTimeout(resolve, WIDE_WAIT))]);
    }
    const seen = new Set();
    return [...mailKnown, ...mailWide].filter((m) => !seen.has(m.uid) && seen.add(m.uid));
}

/** "Which exam today?": said from their mail and to-dos, here. No model hears any of it. */
async function answerWhatsOn(query) {
    const s = settings();
    const account = mailAccount();
    const gone = new Set(s.mailDone || []);
    const notMine = new Set(s.mailNotMine || []);
    const now = Date.now();
    const mails = account ? await mailForDates(account).catch(() => mailKnown) : [];
    const rows = mails.filter((m) => !gone.has(m.uid) && !notMine.has(subjectMark(m.subject))).map((mail) => ({ mail, sense: senseMail(mail, now, taughtOf(mail)) }));
    const out = whatsOn(query, { rows, todos: todos(), now, connected: !!account });
    if (out.mail?.uid) {
        briefOf = { uid: out.mail.uid, at: Date.now() };
    }
    return out;
}

async function briefOfMail() {
    if (!mailAccount()) {
        return undefined;
    }
    if (!(await checkMail({ quiet: true })) && !mailKnown.length) {
        return undefined;
    }
    const brief = mailBrief(mailKnown, Date.now(), taughtOf);
    briefOf = { uid: brief.uid, at: Date.now() };
    return brief;
}

/** Something pressing has arrived: said once, however Fyx is being used, and never for the same mail twice. */
/** Mails already said on the button this run: each once. */
const mailFlashed = new Set();
const FLASH_NEW_FOR = 2 * 60 * 60 * 1000;

function tellAboutMail(quiet = false) {
    const told = new Set(settings().mailTold || []);
    const gone = new Set(settings().mailDone || []);
    const notMine = new Set(settings().mailNotMine || []);
    const top = mailTop().filter((m) => !gone.has(m.uid) && !notMine.has(subjectMark(m.subject)));
    const fresh = top.filter((m) => m.urgent && !told.has(m.uid));
    if (!fresh.length) {
        // Important and just in, though not pressing: said on the button only, once, while you work in another app.
        const justIn = top.find((m) => m.unread && !mailFlashed.has(m.uid) && Date.now() - (m.at || 0) < FLASH_NEW_FOR);
        if (justIn) {
            mailFlashed.add(justIn.uid);
            flashOnFloat(justIn);
        }
        return;
    }
    saveSettings({ mailTold: [...told, ...fresh.map((m) => m.uid)].slice(-200) });
    noteMailShown(fresh);
    const first = fresh[0];
    // Said on the button too, where your eyes are while you work in another app.
    for (const m of fresh) {
        mailFlashed.add(m.uid);
    }
    flashOnFloat(first);
    if (!quiet && Notification.isSupported() && !TEST_HOME) {
        const note = new Notification({ silent: true, title: first.headline, body: `${first.subject}${fresh.length > 1 ? ` · and ${fresh.length - 1} more` : ''}` });
        note.on('click', () => void show('mail', false, false, { mail: { view: 'list' } }));
        note.show();
    }
}

function noteMailShown(list) {
    log.note(`mail: ${list.length} pressing`);
}

function startMailWatch() {
    clearInterval(mailWatcher);
    mailWatcher = setInterval(() => void checkMail(), MAIL_EVERY);
    void checkMail();
}

const mailOptions = () => (TEST_HOME && process.env.FYX_TEST_IMAP ? { connect: () => require('node:net').connect(Number(process.env.FYX_TEST_IMAP), '127.0.0.1') } : {});

async function mailAct(what, value = {}) {
    const user = settings().mail?.user || '';
    switch (what) {
        case 'status':
            return { connected: !!mailAccount(), user };
        case 'passwords':
            await shell.openExternal(APP_PASSWORDS_PAGE);
            return { ok: true };
        case 'compose':
            await shell.openExternal(composeUrl(value, user));
            return { ok: true };
        case 'whatsapp':
            await shell.openExternal(whatsappUrl(value));
            return { ok: true };
        case 'gmail':
            await shell.openExternal(gmailLink(String(value.gmailId || ''), user, String(value.messageId || '')));
            return { ok: true };
        case 'calendar':
            await shell.openExternal(calendarUrl({ title: String(value.title || ''), at: Number(value.at) || Date.now(), timed: !!value.timed, details: String(value.details || '') }, user));
            return { ok: true };
        case 'remind': {
            // A to-do from the mail, due before its event; ticked off like any other, and the mail is one press away.
            const at = Number(value.at) || 0;
            const due = remindAt({ at, timed: !!value.timed, kind: String(value.kind || '') });
            const text = String(value.title || 'Mail').slice(0, 140);
            saveTodos([...todos(), { id: crypto.randomUUID(), text, done: false, at: Date.now(), ...(due ? { dueAt: due } : {}), mailUid: Number(value.uid) || undefined }]);
            return { ok: true, dueAt: due };
        }
        case 'disconnect':
            saveSettings({ mail: null });
            mailKnown = [];
            refreshSoon();
            return { ok: true };
        case 'copy':
            clipboard.writeText(String(value.text || '').slice(0, 500));
            return { ok: true };
        case 'done':
            // Waved away: off the stack, still in the Important tab. Only its number is kept.
            saveSettings({ mailDone: [...(settings().mailDone || []), Number(value.uid)].slice(-200) });
            refreshSoon();
            return { ok: true };
        case 'undone': {
            // Taken off by mistake: it comes back.
            const uid = Number(value.uid);
            const mail = mailKnown.find((m) => m.uid === uid);
            const s = settings();
            saveSettings({ mailDone: (s.mailDone || []).filter((u) => u !== uid), mailNotMine: (s.mailNotMine || []).filter((mark) => !mail || mark !== subjectMark(mail.subject)) });
            refreshSoon();
            return { ok: true };
        }
        case 'teach': {
            // 1: mail like this from them matters. -1: it does not. 0: back to working it out. Kept by sender and topic, so
            // one office's placement drive and its fest night are answered apart (14 Nov).
            const sender = senderMark(value.address);
            const v = Number(value.value) || 0;
            const s = settings();
            const words = wordMarks(value.subject, s.mailSalt);
            const legacy = { ...(s.mailTaught || {}) };
            if (words.length) {
                // The sender-only answer gives way to the answers by topic.
                delete legacy[sender];
                saveSettings({ mailTaught: legacy, mailTopics: teachExample(s.mailTopics, sender, words, v) });
            } else {
                // A subject with nothing to go by: the answer is about the sender.
                if (v) {
                    legacy[sender] = v > 0 ? 1 : -1;
                } else {
                    delete legacy[sender];
                }
                saveSettings({ mailTaught: legacy });
            }
            refreshSoon();
            return { ok: true };
        }
        case 'link': {
            // Only a link from the mail just opened, and only a web address.
            const url = String(value.url || '');
            if (!lastReadLinks.has(url) || !/^https?:\/\//i.test(url)) {
                return { ok: false };
            }
            await shell.openExternal(url);
            return { ok: true };
        }
        case 'connect': {
            const address = String(value.user || '').trim();
            const password = String(value.password || '').replace(/\s+/g, '');
            if (!validAddress(address)) {
                return { ok: false, error: 'That doesn’t look like an email address.' };
            }
            if (password.length < 8) {
                return { ok: false, error: 'Paste the 16-letter App Password Google gave you.' };
            }
            if (!canEncrypt()) {
                return { ok: false, error: 'This computer can’t keep it encrypted, so Fyx won’t store it.' };
            }
            try {
                await checkAccount({ user: address, password }, mailOptions());
            } catch (error) {
                return { ok: false, error: mailProblem(error) };
            }
            saveSettings({ mail: { user: address, secret: safeStorage.encryptString(password).toString('base64') } });
            startMailWatch();
            return { ok: true, user: address };
        }
        case 'list':
        case 'search':
        case 'read': {
            const account = mailAccount();
            if (!account) {
                return { ok: false, connect: true };
            }
            try {
                if (what === 'read') {
                    const mail = await readMail(account, Number(value.uid), mailOptions());
                    lastReadLinks = new Set(mail.details.links);
                    // What the list already knew about it, which reading one mail does not say.
                    const known = mailKnown.find((m) => m.uid === mail.uid);
                    saveSettings({ mailOpened: [...(settings().mailOpened || []), mail.uid].slice(-200) });
                    const whole = { ...mail, important: known?.important, tab: known?.tab, group: known?.group, bulk: known?.bulk };
                    return { ok: true, mail: { ...mail, facts: mailFacts(whole, Date.now(), taughtOf(whole)) } };
                }
                const mails = what === 'list' ? await listMail(account, { limit: 20, ...mailOptions() }) : await searchMail(account, value.words, mailOptions());
                if (what === 'list') {
                    saveSettings({ mailLookedAt: Date.now() });
                    mailKnown = mails;
                    tellAboutMail();
                    refreshSoon();
                }
                const rows = mails.map((whole) => {
                    const { text: _private, ...mail } = whole;
                    const sense = senseMail(whole, Date.now(), taughtOf(whole));
                    return { ...mail, from: nameOf(whole), sense, point: sense.important ? mainPoint(whole) : '' };
                });
                rows.sort((a, b) => Number(b.sense.important) - Number(a.sense.important) || (a.sense.important ? b.sense.score - a.sense.score : 0) || b.at - a.at);
                return { ok: true, mails: rows };
            } catch (error) {
                return { ok: false, error: mailProblem(error) };
            }
        }
        default:
            return { ok: false };
    }
}

const RECONNECT = 'Not connected to VS Code yet: open VS Code with FreeAgentCoder and they connect by themselves, then try again.';

/** Does a checked plan, one action after another, and says how each went. */
async function execute(plan, target = 'desktop', said = '') {
    const results = [];
    let refresh = false;
    let mail;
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
                case 'add_todo': {
                    // "call Maya tomorrow 5pm" sets its own due time and reminder.
                    const { text, dueAt: due } = todoWhen(a.text);
                    saveTodos([...todos(), { id: crypto.randomUUID(), text, done: false, at: Date.now(), ...(due ? { dueAt: due } : {}) }]);
                    results.push({ ok: true, text: due ? `Added to-do: ${text}, ${new Date(due).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : `Added to-do: ${text}` });
                    refresh = true;
                    break;
                }
                case 'remind': {
                    const at = dueAt(a, Date.now());
                    saveTodos([...todos(), { id: crypto.randomUUID(), text: a.text, done: false, at: Date.now(), dueAt: at }]);
                    const day = new Date(at).toDateString() === new Date().toDateString() ? '' : ' tomorrow';
                    results.push({ ok: true, text: `Reminder at ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${day}: ${a.text}` });
                    refresh = true;
                    break;
                }
                case 'timer':
                    results.push(timerDo(a.do, a.seconds));
                    break;
                case 'media':
                    results.push(mediaDo(a.do));
                    break;
                case 'volume':
                    results.push(soundDo(a));
                    break;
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
                case 'read_mail':
                    mail = wantsTheMailItself(said) ? undefined : await briefOfMail();
                    if (!mail) {
                        await show('mail', false, false, { mail: { view: 'list' } });
                        results.push({ ok: true, text: 'Opened your mail' });
                    }
                    break;
                case 'whats_on': {
                    const on = await answerWhatsOn(whatsOnPlan(a.when, a.about));
                    mail = { ...(on.mail || {}), say: on.say };
                    break;
                }
                case 'find_mail':
                    await show('mail', false, false, { mail: { view: 'list', words: a.words } });
                    results.push({ ok: true, text: `Looked in your mail for ${a.words.join(', ')}` });
                    break;
                case 'compose_mail':
                case 'compose_message':
                    await show('mail', false, false, { mail: { view: 'draft', draft: { kind: a.type === 'compose_mail' ? 'mail' : 'whatsapp', to: a.to, subject: a.subject || '', body: a.body } } });
                    results.push({ ok: true, text: 'Written for you to check and send' });
                    break;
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
    return { results, refresh, mail };
}

/** Nothing waits longer than this for a model: past it, the person is told and can try again. The page says "still on it" well before. */
const ASK_LIMIT = 20000;
/** When the free route last said today's answers are used up. */
let askSpentAt = 0;
/** When another model is started beside one that has not answered yet. */
const ASK_STAGGER = 1500;

/** Understanding on the free allowance: FreeAgentCoder's free trial, which answers as a stream. */
async function trialPlan(text, ctx, signal) {
    const res = await fetch(`${SITE_URL}/api/trial/v1/chat/completions`, {
        method: 'POST',
        // Someone is sitting there: the server's quickest models first, and none of them waited on for long.
        headers: { Authorization: `Bearer ${installToken()}`, 'Content-Type': 'application/json', 'X-FAC-Speed': 'instant' },
        body: JSON.stringify({ model: 'fast', messages: messages(text, ctx), temperature: 0.2, response_format: { type: 'json_object' }, max_tokens: 900 }),
        signal,
    });
    if (res.status === 429) {
        askSpentAt = Date.now();
    }
    if (!res.ok) {
        return undefined;
    }
    let content = '';
    for (const line of (await res.text()).split('\n')) {
        if (line.startsWith('data:') && !line.includes('[DONE]')) {
            try {
                content += JSON.parse(line.slice(5)).choices?.[0]?.delta?.content || '';
            } catch {
                // A line that is not an answer.
            }
        }
    }
    return parsePlan(content, ctx.projects, ctx.target) || undefined;
}

/** A plan from one of the person's own keys. */
async function keyPlan(t, text, ctx, signal) {
    const res = await fetch(t.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${t.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: t.model, messages: messages(text, ctx), temperature: 0.2, response_format: { type: 'json_object' }, ...t.extra }),
        signal,
    });
    if (!res.ok) {
        return undefined;
    }
    const body = await res.json();
    return parsePlan(body.choices?.[0]?.message?.content, ctx.projects, ctx.target) || undefined;
}

/** A plan from whichever model answers first. Undefined when none could be asked or none answered in time. */
async function smartPlan(text, ctx, spoken = false) {
    const s = settings();
    // Written, the larger open model splits and completes requests better. Spoken, the quicker one goes first: a
    // conversation cannot wait. Gemini takes over when they are busy.
    const models = spoken ? ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'] : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
    const tries = [
        ...groqKeys().flatMap((key) => models.map((model) => ({ url: 'https://api.groq.com/openai/v1/chat/completions', key, model, extra: { reasoning_effort: 'low', max_completion_tokens: 900 } }))),
        ...geminiKeys().map((key) => ({ url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key, model: 'gemini-2.5-flash', extra: { max_tokens: 900 } })),
    ];
    const own = tries.slice(0, 4).map((t) => (signal) => keyPlan(t, text, ctx, signal));
    const free = (signal) => trialPlan(text, ctx, signal);
    const keysFirst = !!groqKey() || s.voiceMode === 'keys';
    const jobs = s.voiceMode === 'free' ? [free] : keysFirst ? [...own, ...(s.voiceMode === 'keys' ? [] : [free])] : [free, ...own];
    return firstGood(jobs, { stagger: ASK_STAGGER, limit: ASK_LIMIT });
}

const plansWaiting = new Map();
const PLAN_KEEPS = 2 * 60 * 1000;

const READ_MORE = /^(?:please\s+)?(?:read more|read (?:it|that|that one|the mail)|open (?:it|that|that one|the mail)|show (?:it|me|me more|me that)|tell me more|more)[.!]?$/i;

/** How long a conversation goes on after the last thing said, how much of it the model is told, and how much is kept. */
const CHAT_FRESH = 6 * 60 * 60 * 1000;
const CHAT_TOLD = 6;
const CHAT_KEEPS = 200;
const CHAT_DAYS = 30 * 24 * 60 * 60 * 1000;

/**
 * The conversation so far, so a follow-up ("yes, do that", "and the second one?") is understood. It stays on this computer,
 * beside the to-dos. What a mail says is never put here, because this is what the model is told next.
 */
const turns = DEMO || SNAPSHOT ? [] : readJson(FILES.chat, []).filter((t) => t && Date.now() - t.at < CHAT_DAYS);

function noteTurn(said, reply) {
    turns.push({ said: String(said).slice(0, 300), reply: String(reply || '').slice(0, 300), at: Date.now() });
    turns.splice(0, Math.max(0, turns.length - CHAT_KEEPS));
    if (!DEMO && !SNAPSHOT) {
        writeJson(FILES.chat, turns);
    }
}

const recentTurns = () => turns.filter((t) => Date.now() - t.at < CHAT_FRESH);
const savedChat = () => turns.map(({ said, reply, at }) => ({ said, reply, at }));

function clearChat() {
    turns.length = 0;
    if (!DEMO && !SNAPSHOT) {
        writeJson(FILES.chat, turns);
    }
}

const FORGET_CHAT = /^(?:forget (?:this|that|our|the) (?:chat|conversation)|new (?:chat|conversation)|start over|clear (?:the |our |this )?(?:chat|conversation))[.!]?$/i;
/** "Can you see my screen?" and the like: Fyx shows the screen picker so the person draws the part they mean, which then goes to FreeAgentCoder. */
const SEES_SCREEN = /\bscreen\s?shots?\b|\b(?:see|look(?:ing)? at|read|check|capture|grab|scan|analy[sz]e|view|show you)\b[^.\n]{0,24}\b(?:my |the |this )?screen\b|\bwhat(?:'?s| is)?\b[^.\n]{0,20}\bon (?:my |the )?screen\b/i;

function context(opts = {}) {
    const target = opts.target === 'vscode' ? 'vscode' : 'desktop';
    // Six hours of quiet starts a new conversation.
    const recent = recentTurns().slice(-CHAT_TOLD);
    return { now: Date.now(), task: taskAnswer(currentTask(readLive(FILES.live)).status), projects: projectsList(), todos: todos().filter((t) => !t.done), spoken: !!opts.spoken, fallback: opts.fallback === 'todo' ? 'todo' : 'vscode', target, history: recent };
}

/** Reminders that are due: a notification, and the card with the reminder on it. */
function checkReminders() {
    const now = Date.now();
    // A to-do Fyx added from a mail has its own reminder time (the evening before a deadline); others remind when due.
    const due = todos().filter((t) => t.dueAt && !t.done && !t.reminded && (t.remindAt ?? t.dueAt) <= now);
    if (!due.length) {
        return;
    }
    saveTodos(todos().map((t) => (due.some((d) => d.id === t.id) ? { ...t, reminded: true } : t)));
    for (const t of due) {
        if (Notification.isSupported()) {
            const note = new Notification({ silent: true, title: 'Fyx reminder', body: t.text });
            note.on('click', () => void show('today'));
            note.show();
        }
    }
    // A reminder is for them to see, and never takes them away from what they are doing.
    void show('today', false, false, { noFocus: true }).then(() => win.webContents.send('fyx:toast', { text: `Reminder: ${due.map((t) => t.text).join(' · ')}` }));
}

/** Hands a request to FreeAgentCoder in VS Code; with a folder, VS Code opens that project for it. */
/** The title of the window in front, to say where a screen grab came from; empty when it cannot be read. */
function foregroundTitle() {
    if (process.platform !== 'win32') {
        return Promise.resolve('');
    }
    return run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', outsideApp(path.join(__dirname, 'scripts', 'foreground.ps1'))]).then((t) => {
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
        void openBox({ toast: "Fyx couldn't take a picture of the screen. Try again, or check Windows privacy settings for screen capture." });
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

const sameFolder = (a, b) => !!a && !!b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/** This VS Code's own program: named by the extension, else where it is usually installed. */
function vsCodeExe() {
    const said = readJson(FILES.today, undefined)?.exe;
    const places = [
        typeof said === 'string' && path.isAbsolute(said) && /\.exe$/i.test(said) && !said.startsWith('\\\\') ? said : '',
        process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe'),
        process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft VS Code', 'Code.exe'),
    ];
    return places.find((p) => p && fs.existsSync(p));
}

/** Only `npm run test:ui` looks at this: what would have been started. */
const testStarted = [];

/**
 * VS Code started, or the project's window brought to the front, by running its own program: unlike a vscode:// link,
 * that gives VS Code nothing to ask permission about.
 */
function startVsCode(folder) {
    const args = folder && path.isAbsolute(folder) && fs.existsSync(folder) ? [folder] : [];
    if (TEST_HOME) {
        testStarted.push({ folder: folder || '' });
        return true;
    }
    if (IS_MAC) {
        const open = spawn('open', ['-a', 'Visual Studio Code', ...args], { detached: true, stdio: 'ignore' });
        open.on('error', () => undefined);
        open.unref();
        return true;
    }
    const exe = vsCodeExe();
    if (!exe) {
        return false;
    }
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    spawn(exe, args, { detached: true, stdio: 'ignore', env }).unref();
    return true;
}

/**
 * Work for FreeAgentCoder, through its signed inbox: the window that has the project (or the one used last), at once and
 * with nothing for VS Code to ask. With VS Code closed, or that project not open, VS Code is started and the window that
 * opens it takes the task when it is ready.
 */
function toVsCode(text, folder, shot) {
    const secret = linkSecret();
    if (!secret) {
        return false;
    }
    sweepOld(FILES.inbox);
    const lives = readLive(FILES.live);
    const open = folder ? lives.find((s) => sameFolder(s.folder, folder)) : lastWindow(lives);
    if (open) {
        sendCommand(FILES.inbox, secret, { window: open.window, action: 'queue', text, id: shot });
        return true;
    }
    const sent = sendCommand(FILES.inbox, secret, { window: 'any', action: 'queue', text, id: shot, folder });
    const started = startVsCode(folder);
    if (!started && !TEST_HOME) {
        fs.rmSync(path.join(FILES.inbox, `any.${sent.nonce}.json`), { force: true });
    }
    return started;
}

/** The chat in front, in the window used last: asked through the inbox, the window raised from here. */
function focusVsCode(status) {
    const secret = linkSecret();
    const target = status || lastWindow(readLive(FILES.live));
    if (secret && target) {
        sendCommand(FILES.inbox, secret, { window: target.window, action: 'focus' });
    }
    if (target?.folder) {
        return startVsCode(target.folder);
    }
    if (TEST_HOME) {
        testStarted.push({ folder: '' });
        return true;
    }
    return desk.bringToFront(/Visual Studio Code/) || startVsCode(snapshotFolder());
}

const snapshotFolder = () => readJson(FILES.today, undefined)?.projects?.[0]?.folder;

function openFolder(folder) {
    return startVsCode(folder);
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

/** The box, with room round it for its glow. */
const BOX_WIDTH = 640;
/** Air between the box and the taskbar. */
const BOX_LIFT = 14;

function place(height) {
    if (winMode === 'wmenu') {
        placeWidgetMenu(height);
        return;
    }
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    // The Today card stops well short of the screen's bottom (about 80%, at most 660 px) and scrolls inside: grown to the
    // screen's full height it touched the bottom edge and shivered there (the owner, 23 Nov).
    const cap = winMode === 'today' ? Math.min(660, Math.round(area.height * 0.8)) : area.height - MARGIN;
    const h = Math.min(Math.max(height, 56), cap);
    // The agent's card shows over whatever app the person is in: bottom right, clear of its tabs and window buttons.
    const y = winMode === 'agent' ? area.y + area.height - h - MARGIN + 4 : area.y + MARGIN - 4;
    if (winMode === 'setup') {
        // The first thing a new person sees: in the middle, with nothing else around it.
        win.setBounds({ x: Math.round(area.x + (area.width - WIDTH) / 2), y: Math.round(area.y + (area.height - h) / 2), width: WIDTH, height: h });
        tellGeometry(win);
        return;
    }
    // The box rises from the bottom middle of the screen, and grows upwards as it answers. It keeps clear of the taskbar by
    // measuring it: a taskbar that hides itself is not counted out of the work area, yet comes up under the box.
    if (winMode === 'bar') {
        const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        const taskbar = desk.taskbarHeight() / (display.scaleFactor || 1);
        const floor = Math.min(area.y + area.height, display.bounds.y + display.bounds.height - taskbar);
        win.setBounds({ x: area.x + Math.round((area.width - BOX_WIDTH) / 2), y: Math.round(floor - h - BOX_LIFT), width: BOX_WIDTH, height: h });
        tellGeometry(win);
        return;
    }
    // The agent's pill is wider than the card: its task, what it is doing and its time each get a full line, uncut.
    const width = winMode === 'agent' && height <= 130 ? PILL_WIDTH : WIDTH;
    // Beside VS Code the pill opens where the button is, on its side and at its height, so the button seems to open
    // into it, instead of the button going at one place and a pill coming at another (the owner, 22 Nov).
    const button = COMPANION && winMode === 'agent' && floatUp() ? floater.getBounds() : undefined;
    if (button) {
        const left = settings().floatPos?.edge === 'left';
        const top = Math.round(Math.min(Math.max(button.y + button.height / 2 - h / 2, area.y + 4), area.y + area.height - h - 4));
        win.setBounds({ x: left ? area.x + MARGIN - 4 : area.x + area.width - width - MARGIN + 4, y: top, width, height: h });
        tellGeometry(win);
        return;
    }
    win.setBounds(besideWidget({ x: area.x + area.width - width - MARGIN + 4, y, width, height: h }, area));
    tellGeometry(win);
}

/**
 * Settings, Today or Mail opened from the widget come out beside it, not over it: the widget stays as it is. Before,
 * the card took the same corner and the widget faded away until it closed (the owner, 22 Nov). With no room on
 * either side the card keeps its place and the widget makes way, as before.
 */
function besideWidget(bounds, area) {
    if (winMode === 'agent' || !widgetUp() || !widget.isVisible() || widgetAway) {
        return bounds;
    }
    const w = widget.getBounds();
    const overlaps = (b) => b.x < w.x + w.width && w.x < b.x + b.width && b.y < w.y + w.height && w.y < b.y + b.height;
    if (!overlaps(bounds)) {
        return bounds;
    }
    const GAP = 12;
    const top = Math.round(Math.min(Math.max(w.y, area.y + MARGIN - 4), area.y + area.height - bounds.height - 4));
    const left = w.x - bounds.width - GAP;
    const right = w.x + w.width + GAP;
    if (left >= area.x + 4) {
        return { ...bounds, x: left, y: top };
    }
    if (right + bounds.width <= area.x + area.width - 4) {
        return { ...bounds, x: right, y: top };
    }
    return bounds;
}

// ---- Kept out of screenshots, recordings and screen sharing, while still on the screen (0.8.42, lib/capture.js) ----
// Not by hiding, moving or fading anything: Windows is asked to leave Fyx's own windows out of every capture it supports,
// so what is behind them is captured in their place, and they stay drawn on the monitor and take clicks as before.
const CAPTURE_SUPPORT = captureSupport(process.platform, os.release());

/** The windows that float over the person's apps: the bar with its cards, and the floating button or island. The
 * widget lies on the desktop behind the apps and is left as it is. */
const captureWindows = () => [win, floater].filter((w) => w && !w.isDestroyed());

/** Leaves one window out of captures, or in, as the setting says. Never on a Windows that would black it out instead. */
function protectWindow(w) {
    if (!CAPTURE_SUPPORT.ok || !w || w.isDestroyed()) {
        return;
    }
    try {
        w.setContentProtection(settings().captureHide !== false);
    } catch (error) {
        log.note(`capture protection not set: ${error.message}`);
    }
}

function applyCaptureProtection() {
    captureWindows().forEach(protectWindow);
}

/**
 * What Settings shows, read back from Windows itself ('on', 'off' or 'unavailable', with why), for the Fyx windows on the
 * screen: Chromium applies it to a window as it is shown, so a hidden one may still hold its last value.
 */
function captureNow() {
    const shown = captureWindows().filter((w) => w.isVisible());
    return captureStatus({ wanted: settings().captureHide !== false, support: CAPTURE_SUPPORT, affinities: shown.map((w) => desk.displayAffinity(w)), remote: desk.remoteSession() });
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
    protectWindow(win);
    win.loadFile(path.join(__dirname, 'ui', SNAPSHOT && SNAP_MODE.startsWith('float') ? 'float.html' : 'index.html'), { query: { snapshot: SNAPSHOT ? '1' : '', ...(SNAPSHOT && SNAP_MODE.startsWith('widget') ? { widget: '1' } : {}), ...(SNAPSHOT && args.includes('--open') ? { open: '1' } : {}), ...(SNAPSHOT && args.includes('--edit') ? { edit: '1' } : {}), ...(SNAPSHOT && args.includes('--over') ? { over: '1' } : {}) } });
    // Not for the bar while it takes typing: it never had the focus, and a window that cannot be activated is told "blur" as
    // it appears (the bar then closed itself the moment it opened). Going back to an app is seen by the mouse hook and the
    // foreground event instead (startPassive).
    win.on('blur', () => {
        if (barActivates) {
            win.webContents.send('fyx:blur');
        }
    });
    // Windows is shutting down or signing out: no notification about it.
    win.on('session-end', () => {
        quittingQuietly = true;
    });
    win.on('hide', () => {
        stopPassive('hidden');
        // Hidden, it may be made able to activate again (Today, Settings and mail take the keyboard as before).
        setBarActivates(true);
        widgetBack();
    });
    // The keyboard hook never outlives the bar: not a closed window, a page that stopped, or the app ending.
    win.on('closed', () => stopPassive('the window closed'));
    win.webContents.on('render-process-gone', () => stopPassive('the page stopped'));
}

let cardWaiting;

/** The card is shown only once it is drawn and the window fits it, so nothing old or half-sized is ever seen. */
function cardDrawn() {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, 200);
        cardWaiting = () => {
            clearTimeout(timer);
            resolve();
        };
    });
}

async function show(mode, auto = false, listen = false, extra = {}) {
    const now = Date.now();
    const s = settings();
    if (auto && (!s.showOnOpen || now - (s.lastShownAt || 0) < QUIET)) {
        return;
    }
    saveSettings({ lastShownAt: now });
    widgetMenuGone();
    const fromQuietBox = boxQuiet;
    endQuietBox();
    clearTimeout(leaving);
    winMode = mode;
    // The app in front as the box opens, so if you click in to type and then close, focus goes straight back to it.
    if (mode === 'bar' && !win.isVisible()) {
        const f = desk.foreground();
        const mine = [win, widget, floater, captureWin].map((w) => (w && !w.isDestroyed() ? desk.handleOf(w) : 0));
        boxFront = f && !f.desktop && !mine.includes(f.hwnd) ? f : null;
    }
    // Calling the box never takes the focus on Windows: your app keeps it, with no blur (the user's one firm rule). With
    // "Let me type in the bar" off you talk by pressing the mic; on, VS Code opens its own box ready to type (askInVsCode),
    // and anywhere else a click into the field takes the keyboard for typing, and closing gives it back. Voice starts only
    // when you press the mic. A card Fyx raises by itself is quiet the same way. On a Mac the box takes focus the normal
    // way, since this rests on Windows-only window flags.
    const quietCard = !IS_MAC && mode !== 'bar' && !fromQuietBox && !!extra.noFocus;
    // 0.8.26: called by the person, the bar is ready to type at once (the owner, 23 Nov: "the moment we call it, it should
    // be ready to take input"). It takes the keyboard while it is open and hands it back to the app on closing. "Ready to
    // type when called" off in Settings brings back the bar that never takes the focus.
    // Called by the person, the bar takes typing at once without taking the focus (0.8.41): the app in front keeps the
    // Windows foreground; the keys come by the keyboard hook (startPassive). Never win.focus() for the bar on Windows.
    const passiveWanted = !IS_MAC && mode === 'bar' && !auto && !extra.noFocus && settings().barReady !== false;
    // Decided before the bar shows (not where an input method composes the text): the window can be made unable to
    // activate only while it is hidden (setBarActivates).
    const passiveNow = passiveWanted && !usesInputMethod(desk.layoutOf(desk.foreground()?.hwnd));
    const quiet = quietCard || (!IS_MAC && mode === 'bar');
    if (mode !== 'bar') {
        stopPassive('another view');
    }
    if (passiveNow) {
        // A card was up and could still be activated: it goes first, and the bar comes back unable to be.
        if (barActivates && win.isVisible()) {
            win.hide();
        }
        setBarActivates(false);
    } else {
        setBarActivates(true);
    }
    desk.letKeyboard(win, !quiet);
    if (quiet) {
        holdCardKeys();
    }
    place(560);
    if (mode !== 'bar') {
        makeRoomForCard();
    }
    const data = await today();
    void learnName(data.name);
    const greet = auto && mode === 'today' ? greeting(data, now) : undefined;
    const drawn = cardDrawn();
    win.webContents.send('fyx:open', { mode, auto, listen, ...extra, noFocus: quiet, canType: IS_MAC || passiveWanted || settings().boxTyping === true, thread: mode === 'bar' ? savedChat() : undefined, greet, data, shortcut: barKeys() });
    if (!win.isVisible()) {
        await drawn;
        if (winMode !== mode) {
            return;
        }
        win.showInactive();
        desk.keepPressable(win);
        win.webContents.send('fyx:arrive');
    }
    if (quiet) {
        watchOutsideBox();
        if (passiveWanted) {
            startPassive();
        }
    } else if (mode === 'bar' || !auto) {
        win.focus();
    }
    // Settings, the mail box and Today go when you click anywhere else, your app included, as a menu does: they stayed on
    // top of the app you went back to (the owner, 14 Nov). Not while a mail is being written: that would be lost.
    if (!quiet && POPUP_MODES.has(mode) && extra.mail?.view !== 'draft') {
        watchOutsideBox();
    }
}

/** Fyx's panels that close on a click outside them. */
const POPUP_MODES = new Set(['settings', 'mail', 'today']);

// ---- The box ----
// The box is an ordinary window: it takes the keyboard when it opens, so you type into it the normal way, and Windows hands
// focus back to whatever you were in when it closes. A card Fyx raises by itself, such as a reminder, is the one exception:
// it keeps your app in focus and holds only Escape, so it never interrupts you.
let boxOutside = 0;
let boxQuiet = false;

// ---- Passive typing (0.8.41): the bar takes typing without ever taking the focus (lib/passive.js, lib/desk.js) ----
// The app in front stays the Windows foreground the whole time the bar is open: before, "ready to type" called
// win.focus() (0.8.27) and a click in the box took the keyboard (cardKeyboard), and the app lost its focus.
let passive = null;

/**
 * Whether Chromium may activate Fyx's window. Not while the bar takes typing (the owner, 23 Nov: a focus test page showed
 * BLUR and FOCUS on clicking the bar): Chromium activates a window it is clicked in, calling SetForegroundWindow, and a
 * click gives Fyx the right to. With activation off at Chromium's level (setFocusable) a click no longer does, and the
 * Windows flag (WS_EX_NOACTIVATE) is set with it. Electron's setFocusable(false) deactivates a visible window, throwing
 * the focus at the next one (Fyx 0.7.2's focus jumps), and does nothing of the kind for a hidden one (Electron 45's
 * NativeWindowViews::Focus returns at once for a hidden window); setFocusable(true) touches no focus at all. So it is
 * turned off only while hidden, and on again at any time. Either call puts the window on the taskbar; it is taken off.
 */
let barActivates = true;
function setBarActivates(on) {
    if (IS_MAC || !win || win.isDestroyed() || barActivates === on) {
        return true;
    }
    if (!on && win.isVisible()) {
        return false;
    }
    win.setFocusable(on);
    win.setSkipTaskbar(true);
    barActivates = on;
    return true;
}

/** Tells the page whether its box takes typing, and why not when it does not ('ime': type by clicking instead). */
function sendPassive(on, why) {
    if (win && !win.isDestroyed()) {
        win.webContents.send('fyx:passive', { on, why });
    }
}

/** Starts taking typing for the bar: once (never two hooks), and not where an input method composes the text. */
function startPassive() {
    if (passive || IS_MAC || !win || win.isDestroyed()) {
        return !!passive;
    }
    const front = desk.foreground();
    const hkl = desk.layoutOf(front?.hwnd);
    if (usesInputMethod(hkl)) {
        log.note('passive typing not used: the layout in front composes with an input method');
        sendPassive(false, 'ime');
        return false;
    }
    passive = { front: front?.hwnd || 0, hkl, dead: '', high: 0, taken: new Set() };
    if (!desk.keyboardHook(onPassiveKey)) {
        passive = null;
        log.note('passive typing not used: the keyboard hook could not be installed');
        // Typing then takes a click into the box and the keyboard, as before 0.8.41: the window must be able to take it.
        setBarActivates(true);
        sendPassive(false, 'hook');
        return false;
    }
    // Another app coming to the front ends it, and the bar: told by Windows (an event), never looked for on a timer. So
    // does a press of the mouse anywhere outside Fyx (the mouse hook).
    desk.watchForeground(onPassiveFront);
    desk.mouseHook(onPassivePress);
    sendPassive(true);
    log.note('passive typing on');
    return true;
}

/** Stops it: the hook goes at once. Safe to call any number of times, from any way the bar ends. */
function stopPassive(why) {
    desk.unhookKeyboard();
    desk.unhookMouse();
    desk.unwatchForeground();
    if (passive) {
        passive = null;
        // The bar stays up only when an input method took over: a click into the box then takes the keyboard.
        if (why === 'input method') {
            setBarActivates(true);
        }
        sendPassive(false, why === 'input method' ? 'ime' : undefined);
        log.note(`passive typing off: ${why}`);
    }
}

/**
 * A press of a mouse button anywhere while the bar takes typing. Outside Fyx's own windows on top (the bar, the floating
 * button, the screen picker; not the widget, which lies behind the apps) it is the person going back to an app or the
 * desktop: from this moment every key is that app's, and the bar goes, as for any click outside it. The old look at the
 * mouse every 60 ms could miss a quick tap, and the bar then kept the keys (the owner, 23 Nov: Ctrl+V into Google failed).
 */
function onPassivePress(x, y) {
    if (!passive || passive.leaving) {
        return;
    }
    if ([win, floater, captureWin].some((w) => w && !w.isDestroyed() && w.isVisible() && desk.pointIn(w, x, y))) {
        return;
    }
    passive.leaving = true;
    setImmediate(() => {
        stopPassive('a click outside');
        if (winMode === 'bar') {
            hide();
        }
    });
}

/** Another app's window came to the front while the bar takes typing (Fyx's own windows are never reported). */
function onPassiveFront(hwnd) {
    if (passive && hwnd && hwnd !== passive.front) {
        passive.leaving = true;
        // Not from inside Windows' own call: the watch that called is taken away here.
        setImmediate(() => {
            stopPassive('another app came forward');
            if (winMode === 'bar') {
                hide();
            }
        });
    }
}

/** Fyx's own windows: one of them in front is not "another app". */
function fyxWindow(hwnd) {
    return [win, widget, floater, captureWin].some((w) => w && !w.isDestroyed() && desk.handleOf(w) === hwnd);
}

/** Counts for the acceptance test: keys taken, and keys a person pressed (not sent by software) while it was on. */
const passiveSeen = { taken: 0, real: 0 };

/** One key, from the hook: true takes it (to the bar's box, never to the app); false lets it go on to the app. */
function onPassiveKey(ev) {
    if (!passive || passive.leaving || !win || win.isDestroyed() || !win.isVisible() || winMode !== 'bar') {
        return false;
    }
    // A key's release is taken only when its press was.
    if (!ev.down) {
        return passive.taken.delete(ev.vk);
    }
    if (!ev.injected) {
        passiveSeen.real++;
    }
    // Another app in front (its event not here yet): this key is that app's, and typing into the bar ends.
    const front = desk.foreground()?.hwnd || 0;
    if (front && front !== passive.front && !fyxWindow(front)) {
        onPassiveFront(front);
        return false;
    }
    const route = routeKey({ vk: ev.vk, ...desk.modifiers() });
    if (route.pass) {
        return false;
    }
    let edit = route.edit;
    if (edit.type === 'packet') {
        const sent = packetText(ev.scan, passive.high);
        passive.taken.add(ev.vk);
        passive.high = sent.wait || 0;
        if (!sent.text) {
            return true;
        }
        edit = { type: 'text', text: sent.text };
    } else if (edit.type === 'text') {
        // The layout of the moment (Win+Space may have changed it); one that composes with an input method ends passive
        // typing, and the key goes to the app as it would have without Fyx.
        const hkl = desk.layoutOf(passive.front) || passive.hkl;
        if (usesInputMethod(hkl)) {
            setImmediate(() => stopPassive('input method'));
            return false;
        }
        passive.hkl = hkl;
        const typed = desk.keyText(ev.vk, ev.scan, hkl);
        if (typed.dead) {
            passive.dead = typed.dead;
            passive.taken.add(ev.vk);
            return true;
        }
        const text = typed.text || '';
        // Nothing printable (a Ctrl+Alt combination the layout has no character for): the app's.
        if (!text || [...text].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) {
            return false;
        }
        edit = { type: 'text', text: passive.dead ? combineDead(passive.dead, text) : text };
        passive.dead = '';
    } else if (edit.key === 'escape') {
        passive.taken.add(ev.vk);
        setImmediate(() => hide());
        return true;
    } else if (edit.key === 'paste') {
        // Ctrl+V: the clipboard's text, read once the hook has answered. Reading it can wait on the app that owns it, and
        // Windows gives a keyboard hook only a moment before passing the key on without it, or dropping the hook.
        passive.taken.add(ev.vk);
        passiveSeen.taken++;
        setImmediate(async () => {
            if (!passive || passive.leaving || !win || win.isDestroyed()) {
                return;
            }
            let text = '';
            try {
                // Electron 45's clipboard answers with a promise (readText is asynchronous here): treated as text it threw,
                // and Ctrl+V was taken with nothing pasted (the owner, 23 Nov).
                text = String((await clipboard.readText()) || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
            } catch {
                text = '';
            }
            if (text && passive && !passive.leaving && win && !win.isDestroyed()) {
                win.webContents.send('fyx:passiveKey', { type: 'text', text });
            }
        });
        return true;
    }
    passive.taken.add(ev.vk);
    passiveSeen.taken++;
    win.webContents.send('fyx:passiveKey', edit);
    return true;
}

function holdCardKeys() {
    boxQuiet = true;
    try {
        globalShortcut.register('Escape', () => hide());
    } catch {
        // A press elsewhere still closes it.
    }
}

function watchOutsideBox() {
    // The press that opened it is not a press outside it.
    desk.mouseDown();
    clearInterval(boxOutside);
    boxOutside = setInterval(() => {
        if (!desk.mouseDown()) {
            return;
        }
        const b = win.getBounds();
        const p = screen.getCursorScreenPoint();
        if (p.x < b.x || p.x >= b.x + b.width || p.y < b.y || p.y >= b.y + b.height) {
            hide();
        }
    }, 60);
}

function endQuietBox() {
    clearInterval(boxOutside);
    if (boxQuiet) {
        boxQuiet = false;
        globalShortcut.unregister('Escape');
        if (win && !win.isDestroyed()) {
            desk.letKeyboard(win, true);
        }
    }
}

/** The one way the box opens. It listens only when the microphone is pressed: not everyone can talk out loud where they are. */
function openBox({ hear = false, ...extra } = {}) {
    const s = settings();
    return show('bar', false, hear && voiceRoute(s) !== 'none', { ...extra });
}

function shortcutPressed() {
    const open = winMode === 'bar' && win.isVisible();
    if (open) {
        hide();
    }
    // Typing on, in VS Code: VS Code's own box opens instead, so VS Code keeps the focus (each press, even over an answer).
    if (askInVsCode()) {
        return undefined;
    }
    return open ? undefined : openBox();
}

/**
 * Typing while VS Code is in front: FreeAgentCoder opens VS Code's own "Ask Fyx" box instead of Fyx's bar. The box is
 * VS Code's, so VS Code keeps the focus the whole time, with no blur; what is typed comes back through FILES.asks and
 * Fyx answers in its bar without taking the focus. Only with "Let me type in the bar" on (talking needs no keyboard), on
 * Windows, and only for a window whose FreeAgentCoder can do it (asks, in its live status): an older one would ignore it.
 */
function askInVsCode() {
    if (IS_MAC || settings().boxTyping !== true || !/Visual Studio Code/.test(desk.frontTitle())) {
        return false;
    }
    const secret = linkSecret();
    // The window in front says it is focused; switched to a moment ago, it may not have said so yet: the latest one in front.
    const here = readLive(FILES.live)
        .filter((s) => s.asks)
        .sort((a, b) => Number(!!b.focused) - Number(!!a.focused) || (b.focusedAt || 0) - (a.focusedAt || 0))[0];
    if (!secret || !here) {
        return false;
    }
    sendCommand(FILES.inbox, secret, { window: here.window, action: 'ask' });
    return true;
}

/** What was typed into VS Code's own box comes back here; Fyx answers it in its bar without taking the focus. */
const asksSeen = new Set();
function pickUpAsks() {
    const secret = linkSecret();
    const asks = secret ? takeAsks(FILES.asks, secret, Date.now(), asksSeen) : [];
    const last = asks[asks.length - 1];
    if (last) {
        void show('bar', false, false, { say: last.text });
    }
}

function watchAsks() {
    try {
        fs.mkdirSync(FILES.asks, { recursive: true });
        fs.watch(FILES.asks, () => pickUpAsks());
    } catch {
        // The slow look below still finds them.
    }
    setInterval(pickUpAsks, 3000);
    pickUpAsks();
}

// ---- The widget's menu: always at its full size, whatever the size of the widget, in the card's window ----
const WIDGET_MENU_WIDTH = 272;
let widgetMenuOutside;
let widgetMenuClosedAt = 0;
let widgetMenuFront = null;
// The app in front when the box opened. If you click into the box to type, closing it hands the keyboard straight back here.
let boxFront = null;

const MENU_GAP = 8;

function placeWidgetMenu(height) {
    if (!widget || widget.isDestroyed()) {
        return;
    }
    const w = widget.getBounds();
    const area = screen.getDisplayMatching(w).workArea;
    const h = Math.min(Math.max(height, 120), area.height - 12);
    // Beside the widget, never over it, so what changes on it stays in view: its right, or its left when there is no room.
    const right = w.x + w.width + MENU_GAP;
    const left = w.x - MENU_GAP - WIDGET_MENU_WIDTH;
    const x = right + WIDGET_MENU_WIDTH <= area.x + area.width - 6 ? right : Math.max(left, area.x + 6);
    const y = Math.min(Math.max(w.y, area.y + 6), area.y + area.height - h - 6);
    win.setBounds({ x, y, width: WIDGET_MENU_WIDTH, height: h });
    tellGeometry(win);
}

function widgetMenuGone() {
    if (winMode === 'wmenu') {
        clearInterval(widgetMenuOutside);
        if (win && !win.isDestroyed()) {
            desk.letKeyboard(win, true);
        }
    }
}

/**
 * The menu never takes the keyboard from anything, so nothing behind it moves. A press anywhere else closes it, as does its
 * own close button; a colour dialog of its own stays up over it.
 */
async function toggleWidgetMenu() {
    if (winMode === 'wmenu' && win.isVisible()) {
        hide();
        return false;
    }
    // The press on the three dots that closed it, arriving just after.
    if (Date.now() - widgetMenuClosedAt < 600 || !widget || widget.isDestroyed() || widgetAway) {
        return false;
    }
    if (win.isVisible()) {
        hide();
    }
    widgetMenuFront = desk.foreground();
    clearTimeout(leaving);
    winMode = 'wmenu';
    desk.letKeyboard(win, false);
    placeWidgetMenu(470);
    const drawn = cardDrawn();
    // What is on hand if it is recent: the menu shows looks and settings, and is not worth a wait.
    const data = lastToday && Date.now() - lastTodayAt < 60 * 1000 ? lastToday : await today();
    win.webContents.send('fyx:open', { mode: 'wmenu', auto: false, data, layout: widgetLayout(), shortcut: barKeys() });
    await drawn;
    if (winMode !== 'wmenu') {
        return false;
    }
    win.showInactive();
    desk.keepPressable(win);
    win.webContents.send('fyx:arrive');
    clearInterval(widgetMenuOutside);
    // The press that opened it is not a press outside it.
    desk.mouseDown();
    widgetMenuOutside = setInterval(() => {
        const front = desk.foreground();
        if (front?.cls === '#32770') {
            return;
        }
        // Another app came forward by any means: the menu belongs to the widget, and never stays over someone's app.
        if (front && !front.desktop && front.hwnd !== widgetMenuFront?.hwnd && front.hwnd !== desk.handleOf(win) && front.hwnd !== desk.handleOf(widget)) {
            widgetMenuClosedAt = Date.now();
            hide();
            return;
        }
        if (!desk.mouseDown()) {
            return;
        }
        const b = win.getBounds();
        const p = screen.getCursorScreenPoint();
        if (p.x < b.x || p.x >= b.x + b.width || p.y < b.y || p.y >= b.y + b.height) {
            widgetMenuClosedAt = Date.now();
            hide();
        }
    }, 60);
    return true;
}

function greeting(data, now = Date.now()) {
    return data.talk ? helloLine({ name: data.name, now, open: data.counts.open }) : undefined;
}

/**
 * Fyx called (the shortcut, "Hey Fyx", the laptop opening): on the desktop the widget answers, so there are never two
 * of it on screen; over an app, the popup comes.
 */
async function summon(mode, auto = false, listen = false) {
    // Called on purpose: the same box everywhere.
    if (!onDesktop() || !auto) {
        return show(mode, auto, listen);
    }
    const now = Date.now();
    const s = settings();
    if (auto && (!s.showOnOpen || now - (s.lastShownAt || 0) < QUIET)) {
        return undefined;
    }
    saveSettings({ lastShownAt: now });
    if (s.widgetMin) {
        widgetAction('restore');
    }
    const data = await today();
    void learnName(data.name);
    // Called on purpose: typing goes to it.
    if (!auto) {
        widgetKeyboard(true);
    }
    widget.webContents.send('fyx:summon', { listen, focus: !auto && !listen, greet: auto ? greeting(data, now) : undefined });
    return undefined;
}

function hide() {
    stopPassive('hidden');
    endQuietBox();
    // A press in the widget's menu hands it the keyboard. It goes back to whatever had it before the menu goes: once the
    // menu is gone Windows would choose for itself, and Fyx could no longer put it right.
    if (winMode === 'wmenu' && widgetMenuFront && desk.foreground()?.hwnd === desk.handleOf(win)) {
        if (widget && !widget.isDestroyed() && widgetMenuFront.hwnd === desk.handleOf(widget)) {
            widgetKeyboard(true);
        }
        desk.giveKeyboard(widgetMenuFront.hwnd);
    }
    // If you clicked into the box to type, it took the keyboard; closing it hands focus straight back to the app you were in,
    // right where your cursor was. (Only if the box still holds focus — if you clicked another app, that app already has it.)
    if (winMode === 'bar' && boxFront && desk.foreground()?.hwnd === desk.handleOf(win)) {
        desk.giveKeyboard(boxFront.hwnd);
    }
    boxFront = null;
    widgetMenuGone();
    winMode = '';
    if (win && win.isVisible()) {
        win.webContents.send('fyx:leave');
        clearTimeout(leaving);
        leaving = setTimeout(() => {
            if (win && !win.isDestroyed() && !winMode) {
                win.hide();
                // The button comes back the moment the card has gone, not at its next look round (up to half a second).
                followFloat();
            }
        }, LEAVE_TIME);
    }
}

// ---- FreeAgentCoder's agent, followed while the person is in another app (see lib/live.js for when it shows) ----
const LEAVE_TIME = 140;
let resizes = [];
let resizeNoted = 0;
let leaving;
let updater;

function startUpdater(over = {}) {
    updater = createUpdater({
        // A Mac copy has no small updates yet: they are signed for Windows' files. New versions come from the testers' page.
        how: IS_MAC ? 'mac' : process.windowsStore ? 'store' : app.isPackaged ? 'installed' : 'source',
        version: app.getVersion(),
        electron: process.versions.electron,
        resources: process.resourcesPath,
        exe: process.execPath,
        folder: path.join(app.getPath('userData'), 'updates'),
        // The swap waits for Fyx to be gone, so it must go, whatever is still closing.
        onQuit: () => {
            log.note('closing for an update');
            quittingQuietly = true;
            app.quit();
            setTimeout(() => app.exit(0), 2500);
        },
        onChange: (state) => {
            for (const w of [win, widget]) {
                if (w && !w.isDestroyed()) {
                    w.webContents.send('fyx:updateState', state);
                }
            }
            // The whole installer is large, so it asks; said once for each version.
            if (state.stage === 'available' && state.kind === 'full' && settings().updateTold !== state.to && Notification.isSupported() && !TEST_HOME) {
                saveSettings({ updateTold: state.to });
                new Notification({ silent: true, title: `Fyx ${state.to} is here`, body: 'Open Settings, then More, to update. Everything you have stays as it is.' }).show();
            }
        },
        ...over,
    });
    return updater;
}
let winMode = '';
let lastAgent = '';
let following = false;
const agentDismissed = new Set();
const agentUsed = new Set();
const agentShown = new Set();
const agentExpanded = new Set();
const agentCollapsed = new Set();

/** A full-screen window in front (a film, a game, a call, slides): nothing is put over it. */
function fullscreenFront() {
    // Windows' own measure first (0.8.52): a maximised window that fills the screen is not full screen.
    const asked = desk.fullscreenApp();
    if (asked !== undefined) {
        return asked;
    }
    const r = desk.frontRect();
    if (!r || r.desktop || r.width <= 0) {
        return false;
    }
    const dip = process.platform === 'win32' ? screen.screenToDipRect(null, r) : r;
    const b = screen.getDisplayMatching(dip).bounds;
    return Math.abs(dip.x - b.x) <= 2 && Math.abs(dip.y - b.y) <= 2 && Math.abs(dip.width - b.width) <= 4 && Math.abs(dip.height - b.height) <= 4;
}

function agentPayload(pick) {
    const view = agentExpanded.has(pick.key) ? 'card' : agentCollapsed.has(pick.key) ? 'pill' : pick.view;
    return { status: pick.status, view, key: pick.key, companion: COMPANION, todos: todos().filter((t) => !t.done && t.agent !== 'working').slice(0, 3).map((t) => ({ id: t.id, text: t.text })) };
}

/** What the agent is on, for the widget's tiles and the floating button's ring: sent only when something shown changed. */
let lastNow = '';
function tellNow() {
    const now = currentTask(readLive(FILES.live));
    const s = now.status;
    const sig = JSON.stringify([now.connected, now.key, now.project, s?.state, s?.steps, s?.doing, s?.approval?.id, s?.files, s?.preview, s?.project, s?.estimate, s?.reply, now.recent]);
    if (sig === lastNow) {
        return;
    }
    lastNow = sig;
    if (widget && !widget.isDestroyed()) {
        widget.webContents.send('fyx:agentNow', now);
    }
    sendFloat(now);
}

/**
 * A VS Code window has just opened with FreeAgentCoder in it: Fyx says it is there, at once, on the island or as a pill
 * slid out of the button (0.8.43, the owner, 28 Nov: "once they open the agent, the island or anything should appear,
 * without manually turning it on"). Each window once. Windows already open when Fyx starts are greeted only if VS Code
 * is in front (Fyx was most likely just started by it).
 */
const liveSeen = new Set();
let liveReadOnce = false;
function greetNewWindows(lives, now = Date.now()) {
    const fresh = lives.filter((s) => !liveSeen.has(s.window));
    fresh.forEach((s) => liveSeen.add(s.window));
    const first = !liveReadOnce;
    liveReadOnce = true;
    if (COMPANION || !fresh.length || fullscreenFront()) {
        return;
    }
    const opened = first ? fresh.find((s) => s.focused) : fresh.find((s) => now - s.at < 60_000);
    if (!opened) {
        return;
    }
    const title = 'FreeAgentCoder is ready';
    const line = `${opened.project ? `${opened.project}: ` : ''}I'll keep you posted on its tasks, here and over any app`;
    if (floatIsland()) {
        islandReply = { title, line, until: now + 7000 };
        sendFloat();
        setTimeout(() => sendFloat(), 7100);
        return;
    }
    if (!floatUp() || floatHidden(settings(), now, floatHiddenNow) || floatOpen) {
        return;
    }
    clearTimeout(floatFlashTimer);
    floatFlash = { title, text: line, uid: null, kind: 'hello' };
    floatUsedAt = now;
    setFloatTuck(false);
    if (floater.isVisible()) {
        floater.setBounds(floatHome());
    }
    sendFloat();
    floatFlashTimer = setTimeout(endFloatFlash, 9000);
}

/** When the island beside VS Code was last drawn again for its clock. */
let islandTickAt = 0;
/** The task the island beside VS Code last drew, so its window can stay away when there is none. */
let companionStatus = null;
const COMPANION_DONE_SHOWN_MS = 60_000;
function companionTaskShown(now = Date.now()) {
    const st = companionStatus;
    if (!st) {
        return false;
    }
    if (st.state === 'working' || st.state === 'waiting') {
        return true;
    }
    return ['done', 'failed', 'paused', 'stopped'].includes(st.state) && now - (st.endedAt || st.at || 0) < COMPANION_DONE_SHOWN_MS;
}
/** Until when the big card beside VS Code may show: only after Details in the island, for 12 seconds. */
let companionCardUntil = 0;
const COMPANION_CARD_MS = 12_000;

async function followAgent() {
    tellNow();
    // Beside VS Code, while a task works, the island is drawn again every five seconds: its time left, elapsed time and
    // border move live, not only when the next step arrives (the owner, 28 Nov: "live and correctly instead of static").
    if (COMPANION && Date.now() - islandTickAt > 5000 && currentTask(readLive(FILES.live)).status?.state === 'working') {
        islandTickAt = Date.now();
        sendFloat();
    }
    // Fyx's answer to a moment is still showing.
    if (following || !win || win.isDestroyed() || Date.now() < momentReplyUntil) {
        return;
    }
    following = true;
    try {
        const lives = readLive(FILES.live);
        greetNewWindows(lives);
        let pick = pickAgent(lives, {
            mode: settings().agentCard || 'always',
            dismissed: agentDismissed,
            fullscreen: fullscreenFront(),
            ...(COMPANION ? { awayMs: COMPANION_AWAY_MS, longMs: COMPANION_LONG_MS } : {}),
        });
        if (!pick && COMPANION && Date.now() < helloUntil && !agentDismissed.has('hello')) {
            pick = { status: COMPANION_HELLO, view: 'pill', key: 'hello' };
        }
        // Beside VS Code the island says it all: the big card comes only when asked for with Details in the island, and
        // goes by itself 12 seconds later (the owner, 28 Nov: "shown only when clicked on the island ... a cool-down").
        if (COMPANION && Date.now() > companionCardUntil) {
            if (winMode === 'agent') {
                hide();
            }
            return;
        }
        // The island chosen: the agent's state is on the island already, and a moment goes there too, opened up.
        if (!COMPANION && floatIsland()) {
            const m = fullscreenFront() || islandQuiet() ? null : currentMoment();
            const next = m && !agentDismissed.has(`moment:${m.id}`) ? m : null;
            if ((next?.id || '') !== (islandMoment?.id || '')) {
                islandMoment = next;
                sendFloat();
            }
            if (winMode === 'agent') {
                hide();
            }
            return;
        }
        // Nothing from the coding agent: a moment of the person's day, if one is due (lib/moments.js).
        if (!pick && !COMPANION && !fullscreenFront()) {
            const m = currentMoment();
            if (m && !agentDismissed.has(`moment:${m.id}`)) {
                pick = { status: { state: 'moment', task: m.title, line: m.line, moment: m }, view: 'pill', key: `moment:${m.id}` };
            }
        }
        if (!pick) {
            if (winMode === 'agent') {
                hide();
            }
            return;
        }
        // The person is using Fyx's card for something else: it is not taken over.
        if (win.isVisible() && winMode && winMode !== 'agent') {
            return;
        }
        const agent = agentPayload(pick);
        const sig = JSON.stringify(agent);
        if (winMode === 'agent' && win.isVisible() && sig === lastAgent) {
            return;
        }
        lastAgent = sig;
        if (!agentShown.has(pick.key)) {
            agentShown.add(pick.key);
            noteUsage({ agentShown: 1 });
        }
        if (winMode === 'agent' && win.isVisible()) {
            win.webContents.send('fyx:agent', agent);
            return;
        }
        winMode = 'agent';
        // The pill has three lines now: the task, what it is doing, and its time and progress; a long task's name takes two.
        place(agent.view === 'pill' ? (agent.status?.state === 'moment' ? 132 : String(agent.status?.task || '').length > 40 ? 124 : 104) : 380);
        makeRoomForCard();
        win.webContents.send('fyx:open', { mode: 'agent', auto: true, agent, data: await today(), shortcut: barKeys() });
        // Shown without taking the keyboard from whatever the person is typing into.
        win.showInactive();
        desk.keepPressable(win);
        // The button steps aside as the pill arrives, not half a second later with both on screen.
        followFloat();
    } finally {
        following = false;
    }
}

// ---- Moments (lib/moments.js): Fyx stepping in at the points of the day where it helps, and following them up ----
let momentsNow = new Map();

/** The events of the next hours and the last few, from what Fyx got ready (prep packs keep their time and links). */
function momentEvents(now = Date.now()) {
    const kinds = { Interview: 'interview', Exam: 'exam', Meeting: 'meeting' };
    return readJobs()
        .filter((j) => j.kind === 'prep' && j.at && j.at > now - 5 * 60 * 60 * 1000 && j.at < now + 60 * 60 * 1000 && !['undone', 'dismissed'].includes(j.state))
        .map((j) => {
            const [label, ...rest] = String(j.title).split(': ');
            const mail = mailKnown.find((m) => m.uid === j.uid);
            return { id: `${j.uid}:${j.at}`, kind: kinds[label] || 'meeting', label, title: rest.join(': ') || j.title, at: j.at, link: j.pack?.links?.[0], hasLogin: !!j.pack?.hasLogin, uid: j.uid, bulk: !!mail?.bulk, address: mail && !mail.bulk && !/no-?reply/i.test(mail.address || '') ? mail.address : '' };
        });
}

/** The moment to show now; the first time it shows, that is noted, so it shows for its two minutes and no more. */
function currentMoment() {
    const now = Date.now();
    const seen = settings().moments || {};
    const dues = todos().filter((t) => !t.done && t.dueAt).map((t) => ({ id: t.id, text: t.text, dueAt: t.dueAt, allDay: !!t.allDay, mail: t.mail }));
    const m = momentNow({ now, events: momentEvents(now), dues, seen, front: frontKind });
    if (!m) {
        return null;
    }
    momentsNow.set(m.id, m);
    const was = seen[m.id];
    if (!was?.shown || (was.until && was.until <= now)) {
        saveSettings({ moments: trimSeen({ ...seen, [m.id]: { ...was, shown: now, event: !!m.event, until: undefined } }, now) });
        log.note(`moment: ${m.id}`);
    }
    return m;
}

/** What Fyx says back, as a friend would: warm, short, and never more than the moment needs. */
const MOMENT_REPLIES = {
    in: ["Great, you're in.", "I'll remind you 30 minutes before, with the link ready."],
    out: ["Got it, I'll leave this one out.", 'No more reminders about it.'],
    good: ['Nice work!', 'I noted it. On to the next one.'],
    skipped: ['No worries.', "If there's a next one, I'll have it ready for you."],
    plan: ['Done.', 'A practice slot is on your list for tomorrow at 6 PM.'],
    no: ['Okay.', "You've got this."],
};
let momentReplyUntil = 0;

/** The pill stays a few seconds with Fyx's answer, then goes. */
function momentReply(title, line) {
    if (floatIsland()) {
        islandMoment = null;
        islandReply = { title, line, until: Date.now() + 3500 };
        sendFloat();
        setTimeout(() => sendFloat(), 3600);
        return;
    }
    if (!win || win.isDestroyed()) {
        return;
    }
    momentReplyUntil = Date.now() + 3500;
    win.webContents.send('fyx:agent', agentPayload({ status: { state: 'moment', task: title, line, moment: { actions: [] } }, view: 'pill', key: 'moment:reply' }));
    setTimeout(() => {
        if (Date.now() >= momentReplyUntil && winMode === 'agent') {
            hide();
        }
    }, 3600);
}

/** What the person said about taking part in each event ("in" or "out"), keyed by mail and time. */
function rsvpOf(s = settings()) {
    return Object.fromEntries(Object.entries(s.moments || {}).filter(([id, v]) => id.startsWith('ask:') && v.acted).map(([id, v]) => [id.slice(4), v.acted]));
}

/**
 * The person on an event, from the island or a moment: it's mine (followed from now on), or not for me (no more about
 * it, its mail off the stack, and mail with its subject taken as not theirs, as "not mine" by voice does).
 */
function eventSay(uid, at, answer) {
    const out = answer === 'out';
    saveSettings({ moments: trimSeen(afterAnswer(settings().moments || {}, `ask:${uid}:${at}`, out ? 'out' : 'in')) });
    if (out) {
        const s = settings();
        const mail = mailKnown.find((m) => m.uid === uid);
        saveSettings({ mailDone: [...new Set([...(s.mailDone || []), uid])].slice(-300), ...(mail ? { mailNotMine: [...(s.mailNotMine || []), subjectMark(mail.subject)].slice(-100) } : {}) });
    }
    noteUsage({ momentsOk: 1 });
    refreshSoon();
    return { ok: true, text: out ? "Got it, that one isn't yours. I'll leave it out." : "Great, I'll keep you posted on it." };
}

/** The person answering a moment: each press does its step, then the moment is answered (or put off) and goes. */
async function momentAct(key, action) {
    const id = key.replace(/^moment:/, '');
    const m = momentsNow.get(id);
    const answer = (what, which = id) => saveSettings({ moments: trimSeen(afterAnswer(settings().moments || {}, which, what)) });
    agentDismissed.add(key);
    if (!m) {
        hide();
        return { ok: false };
    }
    if (action !== 'close') {
        noteUsage({ doIt: 1, momentsOk: 1 });
    }
    answer(action);
    const event = id.split(':').slice(1).join(':');
    if (action === 'out') {
        // Not taking part: no more about it, and its mail leaves the stack.
        answer('out', `ask:${event}`);
        if (m.ref?.uid) {
            const mail = mailKnown.find((x) => x.uid === m.ref.uid);
            const st = settings();
            saveSettings({ mailDone: [...new Set([...(st.mailDone || []), m.ref.uid])].slice(-300), ...(mail ? { mailNotMine: [...(st.mailNotMine || []), subjectMark(mail.subject)].slice(-100) } : {}) });
            refreshSoon();
        }
    }
    if (action === 'plan') {
        const at = new Date();
        at.setDate(at.getDate() + 1);
        at.setHours(18, 0, 0, 0);
        saveTodos([...todos(), { id: crypto.randomUUID(), text: `Practice: ${m.ref?.title || 'what came up'} (25 min)`, done: false, at: Date.now(), dueAt: at.getTime(), remindAt: at.getTime() - 15 * 60 * 1000, by: 'fyx' }]);
    }
    if (MOMENT_REPLIES[action]) {
        momentReply(...MOMENT_REPLIES[action]);
    } else {
        hide();
    }
    switch (action) {
        case 'join':
            if (/^https:\/\//i.test(m.ref?.link || '')) {
                await shell.openExternal(m.ref.link);
            }
            return { ok: true };
        case 'details':
            if (m.ref?.uid) {
                await show('mail', false, false, { mail: { view: 'opening', uid: m.ref.uid } });
            }
            return { ok: true };
        case 'done':
            if (m.ref?.todo) {
                saveTodos(todos().map((t) => (t.id === m.ref.todo ? { ...t, done: true, doneAt: Date.now() } : t)));
            }
            return { ok: true, text: 'Ticked off.' };
        case 'thanks':
            await show('mail', false, false, { mail: { view: 'draft', draft: { kind: 'mail', to: m.ref.address, subject: `Thank you: ${m.ref.title}`, body: `Hi,\n\nThank you for your time today. I enjoyed the conversation and learning more about the role, and I look forward to hearing from you.\n\nRegards,\n${knownName || ''}`.trimEnd() } } });
            return { ok: true };
        default:
            // Went well, not great, later, remind me tomorrow, closed: noted, and that is all.
            return { ok: true };
    }
}

/** What the agent's card asks for: answers and Stop go to the window running the task, without opening it. */
async function agentAct(action, key, value) {
    if (String(key).startsWith('moment:')) {
        return momentAct(key, action === 'moment' ? String(value || '') : action);
    }
    const lives = readLive(FILES.live);
    const status = lives.find((s) => taskKey(s) === key);
    const secret = linkSecret();
    const used = () => {
        saveSettings({ agentCloses: 0 });
        if (!agentUsed.has(key)) {
            agentUsed.add(key);
            noteUsage({ agentUsed: 1 });
        }
    };
    const send = (what, to = status) => {
        if (!secret || !to) {
            return false;
        }
        sendCommand(FILES.inbox, secret, { window: to.window, ...what });
        return true;
    };
    const again = () => {
        lastAgent = '';
        void followAgent();
    };
    switch (action) {
        case 'allow':
        case 'allow-rest':
        case 'deny':
            if (!status?.approval) {
                return { ok: false, text: 'That was already answered.' };
            }
            used();
            return { ok: send({ action, id: status.approval.id }), text: action === 'deny' ? 'Told it no.' : 'Allowed. It carries on.' };
        case 'stop':
            used();
            return { ok: send({ action: 'stop' }), text: 'Stopping it.' };
        case 'get-fyx':
            // The pill's "Get Fyx for desktop": VS Code opens the download it knows (FreeAgentCoder 0.7.0's get-fyx).
            return { ok: send({ action: 'get-fyx' }, status || lastWindow(lives)), text: 'Opening the Fyx download in VS Code.' };
        case 'continue':
            used();
            return { ok: send({ action: 'queue', text: 'continue' }), text: 'Carrying on.' };
        case 'queue':
        case 'next': {
            const todo = action === 'next' ? todos().find((t) => t.id === value) : null;
            const text = (todo ? todo.text : String(value || '')).trim().slice(0, 1500);
            const to = status || lastWindow(lives);
            if (!text || !send({ action: 'queue', text }, to)) {
                return { ok: false, text: RECONNECT };
            }
            used();
            if (todo) {
                saveTodos(todos().map((t) => (t.id === todo.id ? { ...t, agent: 'working', sentAt: Date.now() } : t)));
            }
            const busy = to.state === 'working' || to.state === 'waiting';
            return { ok: true, text: busy ? 'Next up: it starts when this one is done.' : 'Sent to FreeAgentCoder.' };
        }
        case 'open':
            // Also the widget's VS Code tile, which works with no task at all.
            if (status) {
                used();
            }
            hide();
            focusVsCode(status);
            return { ok: true };
        case 'preview': {
            // The running task's, or a recent one's: only ever a local address.
            const address = status?.preview || String(value || '');
            if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?(\/|$)/i.test(address)) {
                return { ok: false };
            }
            used();
            await shell.openExternal(address);
            return { ok: true };
        }
        case 'expand':
        case 'collapse':
            (action === 'expand' ? agentExpanded : agentCollapsed).add(key);
            (action === 'expand' ? agentCollapsed : agentExpanded).delete(key);
            again();
            return { ok: true };
        case 'close': {
            agentDismissed.add(key);
            hide();
            noteUsage({ agentClosed: 1 });
            if (agentUsed.has(key)) {
                return { ok: true };
            }
            // Closed three times without being of use: it shows up only when it is needed from now on.
            const closes = (settings().agentCloses || 0) + 1;
            if (closes >= 3 && (settings().agentCard || 'always') === 'always') {
                saveSettings({ agentCard: 'needs', agentCloses: 0 });
                if (Notification.isSupported()) {
                    new Notification({ silent: true, title: 'Fyx', body: "Got it. I'll only show up when FreeAgentCoder needs you or has finished. You can change that in Settings." }).show();
                }
            } else {
                saveSettings({ agentCloses: closes });
            }
            return { ok: true };
        }
        default:
            return { ok: false };
    }
}

// ---- The desktop widget: Fyx on the desktop itself, in a corner, behind the apps, sized and put away by the person ----
let widget;
let widgetReady = false;
let widgetTimer;
let iconTimer;
let deskTimer;
let deskLifted = false;
let lastFront = 0;
let widgetClosing = false;
/** Closing for an update or with Windows, or the notification has gone out: nothing more to say. */
let quittingQuietly = false;
let fyxRunning = false;
const OFF_TOAST = '<toast activationType="protocol" launch="fyx://start"><visual><binding template="ToastGeneric"><text>Fyx is off</text><text>Click here to turn it back on. You can also open Fyx from the Start menu.</text></binding></visual></toast>';
let widgetForCard = false;
const WIDGET_SIZES = { s: { width: 316, height: 352 }, m: { width: 356, height: 496 }, l: { width: 376, height: 640 }, mini: { width: 256, height: 68 }, island: { width: 460, height: 150 } };

function widgetLayout(s = settings()) {
    const auto = s.widgetSize === 'auto';
    // Minimised, it is the island at the top of the desktop (0.8.26); the pill where it was is the other choice.
    return { size: s.widgetMin ? (s.widgetMinStyle === 'pill' ? 'mini' : 'island') : auto ? (s.widgetAutoNow === 'l' ? 'l' : 'm') : ['s', 'm', 'l'].includes(s.widgetSize) ? s.widgetSize : 'm', auto, locked: !!s.widgetLocked };
}

function widgetSizeNow(s = settings(), area = widgetDisplay(s).workArea) {
    const size = WIDGET_SIZES[widgetLayout(s).size];
    // On a small screen it is shortened, and its tiles scroll inside it.
    return { width: size.width, height: Math.min(size.height, area.height - 20) };
}

function widgetDisplay(s = settings()) {
    return screen.getAllDisplays().find((d) => d.id === s.widgetPos?.display) || screen.getPrimaryDisplay();
}

/** The island: in the middle of the top of the desktop, whatever the widget's own place is (that is kept for later). */
/**
 * The widget's island: minimised in place, at the widget's own top (the widget's rule: it minimises in place), and never
 * under the floating island at the top middle (the owner, 23 Nov: two of them overlapped there).
 */
function islandBounds(area, size = WIDGET_SIZES.island, s = settings()) {
    const full = WIDGET_SIZES[s.widgetSize] || WIDGET_SIZES.m;
    const at = s.widgetPos ? { x: s.widgetPos.x + Math.round((full.width - size.width) / 2), y: s.widgetPos.y } : { x: Math.round(area.x + (area.width - size.width) / 2), y: area.y + 2 };
    let box = { ...place_.keepOnScreen(at, size, area), ...size };
    if (s.float !== false && s.floatStyle === 'island') {
        const top = { x: Math.round(area.x + (area.width - 480) / 2), y: area.y, width: 480, height: 70 };
        const touches = box.x < top.x + top.width && top.x < box.x + box.width && box.y < top.y + top.height;
        if (touches) {
            box = { ...box, y: area.y + 72 };
        }
    }
    return box;
}
const islandNow = (s = settings()) => widgetLayout(s).size === 'island';

/** Where it was put, kept on the screen; top right until it has been placed. */
function widgetBounds(s = settings()) {
    const area = widgetDisplay(s).workArea;
    if (islandNow(s)) {
        return islandBounds(area);
    }
    const size = widgetSizeNow(s, area);
    const at = s.widgetPos ? place_.keepOnScreen(s.widgetPos, size, area) : { x: area.x + area.width - size.width - place_.EDGE, y: area.y + place_.EDGE };
    return { ...at, ...size };
}

/** The desktop's icons in Electron's units, and the size of an icon's square; null where they cannot be read. */
function iconLayout() {
    const seen = desk.desktopIcons();
    if (!seen || !screen.screenToDipRect) {
        return null;
    }
    const dip = screen.screenToDipRect(null, { x: 0, y: 0, width: seen.cell.width, height: seen.cell.height });
    const icons = seen.icons.map((p) => screen.screenToDipPoint(p));
    return { icons, cell: { width: Math.max(40, dip.width), height: Math.max(40, dip.height) } };
}

const SIZES_LARGEST_FIRST = (s) => ['m', 's', 'mini'].filter((n) => n !== 'mini' || !s.widgetSizeChosen).map((n) => [n, WIDGET_SIZES[n]]);

/** The first time: the free space on the desktop decides where it goes, and how big, the way an icon finds its square. */
function placeFirstTime() {
    const s = settings();
    if (s.widgetPos) {
        return;
    }
    const display = screen.getPrimaryDisplay();
    const layout = iconLayout();
    if (!layout) {
        return;
    }
    const spot = place_.firstPlace(display.workArea, SIZES_LARGEST_FIRST(s), layout.icons, layout.cell);
    saveSettings({ widgetPos: { x: spot.x, y: spot.y, display: display.id }, widgetSize: spot.size === 'mini' ? 's' : spot.size, widgetMin: spot.size === 'mini', widgetFound: { under: spot.under, icons: layout.icons.length } });
}

/** Asked for, or after a change of size: the nearest place clear of the icons, gliding there. */
function moveToFreeSpot(near = true) {
    if (!widget || widget.isDestroyed()) {
        return false;
    }
    const layout = iconLayout();
    if (!layout) {
        return false;
    }
    const s = settings();
    const display = widgetDisplay(s);
    const size = widgetSizeNow(s, display.workArea);
    const from = widget.getBounds();
    if (near && place_.iconsUnder({ x: from.x, y: from.y, ...size }, layout.icons, layout.cell) === 0) {
        return true;
    }
    const spot = place_.bestSpot(display.workArea, size, layout.icons, layout.cell, near ? from : undefined);
    saveSettings({ widgetPos: { x: spot.x, y: spot.y, display: display.id } });
    glideWidget(from, { x: spot.x, y: spot.y, ...size });
    return spot.under === 0;
}

let widgetAnim;
function glideWidget(from, to) {
    const started = Date.now();
    clearInterval(widgetAnim);
    widgetAnim = setInterval(() => {
        if (!widget || widget.isDestroyed()) {
            return clearInterval(widgetAnim);
        }
        const t = Math.min(1, (Date.now() - started) / 200);
        const ease = 1 - (1 - t) ** 3;
        widget.setBounds({ x: Math.round(from.x + (to.x - from.x) * ease), y: Math.round(from.y + (to.y - from.y) * ease), width: to.width ?? from.width, height: to.height ?? from.height });
        if (t >= 1) {
            clearInterval(widgetAnim);
            tellGeometry(widget);
        }
        return undefined;
    }, 12);
}

const MORPH_FADE = 130;
const MORPH_TIME = 440;
let morphTimer;

/** Where the new size goes: the side it sits nearer keeps its place, so by the right edge it grows to the left, low down it grows upwards. */
function morphTarget(from, s = settings()) {
    const area = widgetDisplay(s).workArea;
    const size = widgetSizeNow(s, area);
    const right = from.x + from.width / 2 > area.x + area.width / 2;
    const low = from.y + from.height / 2 > area.y + area.height / 2;
    return { ...place_.keepOnScreen({ x: right ? from.x + from.width - size.width : from.x, y: low ? from.y + from.height - size.height : from.y }, size, area), ...size };
}

/**
 * From one size to another, minimised included: what is on it fades, the card itself grows or shrinks slowly and evenly with
 * the new layout already in it, and what is on it fades back. Pressed again on the way, it carries on from where it is.
 */
function morphWidget(makeRoom = false) {
    if (!widget || widget.isDestroyed()) {
        return;
    }
    const s = settings();
    const from = widget.getBounds();
    const area = widgetDisplay(s).workArea;
    // To the island and back: the island has its own place at the top, and the widget comes back to its own spot.
    const wasIsland = from.width === WIDGET_SIZES.island.width && from.height === WIDGET_SIZES.island.height;
    let to;
    if (islandNow(s)) {
        to = islandBounds(area);
    } else if (wasIsland && s.widgetPos) {
        const size = widgetSizeNow(s, area);
        to = { ...place_.keepOnScreen(s.widgetPos, size, area), ...size };
    } else {
        to = morphTarget(from, s);
        saveSettings({ widgetPos: { x: to.x, y: to.y, display: widgetDisplay(s).id } });
    }
    clearInterval(widgetAnim);
    clearTimeout(morphTimer);
    const quick = systemPreferences.getAnimationSettings?.().prefersReducedMotion;
    const done = () => {
        if (!widget || widget.isDestroyed()) {
            return;
        }
        widget.setBounds(to);
        tellGeometry(widget);
        widget.webContents.send('fyx:morph', false);
        if (winMode === 'wmenu') {
            placeWidgetMenu(win.getBounds().height);
        }
        // A bigger box may now sit on icons: it makes room, but not while the person is looking at it.
        if (makeRoom && !settings().widgetLocked) {
            const layout = iconLayout();
            if (layout && place_.iconsUnder(widget.getBounds(), layout.icons, layout.cell) > 0) {
                moveWhenAway('a bigger size sat on icons');
            }
        }
    };
    if (quick) {
        widget.webContents.send('fyx:widgetLayout', widgetLayout());
        done();
        return;
    }
    widget.webContents.send('fyx:morph', true);
    morphTimer = setTimeout(() => {
        if (!widget || widget.isDestroyed()) {
            return;
        }
        widget.webContents.send('fyx:widgetLayout', widgetLayout());
        // One resize while what is on it is faded out, then it fades back in: a transparent window resized 80 times a
        // second stuttered on Windows (the owner, 23 Nov: "transitions are laggy and stuttering").
        widgetAnim = setTimeout(() => {
            if (!widget || widget.isDestroyed()) {
                return;
            }
            widget.setBounds(to);
            done();
        }, 12);
    }, MORPH_FADE);
}

let widgetDragTimer;
/** Dragged by its top, unless locked: it follows the mouse, then settles on the grid, clear of the icons. */
function widgetDrag(phase) {
    if (!widget || widget.isDestroyed() || settings().widgetLocked) {
        return;
    }
    if (phase === 'start') {
        const b = widget.getBounds();
        const cursor = screen.getCursorScreenPoint();
        const grab = { x: cursor.x - b.x, y: cursor.y - b.y };
        clearInterval(widgetAnim);
        clearInterval(widgetDragTimer);
        widgetDragTimer = setInterval(() => {
            const p = screen.getCursorScreenPoint();
            widget.setBounds({ x: p.x - grab.x, y: p.y - grab.y, width: b.width, height: b.height });
        }, 10);
        return;
    }
    clearInterval(widgetDragTimer);
    const from = widget.getBounds();
    const display = screen.getDisplayMatching(from);
    const layout = iconLayout() || { icons: [], cell: { width: 76, height: 100 } };
    const to = place_.settle(from, display.workArea, layout.icons, layout.cell);
    saveSettings({ widgetPos: { ...to, display: display.id }, widgetIcons: layout.icons.length });
    glideWidget(from, to);
}

/** A new icon landed under the widget: it steps aside, the way icons make room, unless it is locked there. */
function followIcons() {
    const s = settings();
    if (!widget || widget.isDestroyed() || !widget.isVisible() || s.widgetLocked) {
        return;
    }
    const layout = iconLayout();
    if (!layout || layout.icons.length === s.widgetIcons) {
        return;
    }
    saveSettings({ widgetIcons: layout.icons.length });
    if (place_.iconsUnder(widget.getBounds(), layout.icons, layout.cell) > 0) {
        moveWhenAway('a new icon landed under it');
    }
}

/**
 * The widget making room for icons never jumps in front of the person (the owner, 23 Nov: "the widget moves all of a
 * sudden from one position to the side"). It waits until an app is in front, behind which it moves at once, unseen;
 * the person's own "Move to a free spot" still moves it straight away. Each move is noted with its reason.
 */
let roomWanted = '';
function moveWhenAway(why) {
    if (islandNow()) {
        return;
    }
    roomWanted = why;
    if (!onDesktop()) {
        makeRoomNow();
    }
}

function makeRoomNow() {
    if (!roomWanted || !widget || widget.isDestroyed() || settings().widgetLocked) {
        roomWanted = '';
        return;
    }
    const layout = iconLayout();
    if (!layout) {
        return;
    }
    const s = settings();
    const display = widgetDisplay(s);
    const size = widgetSizeNow(s, display.workArea);
    const from = widget.getBounds();
    const spot = place_.bestSpot(display.workArea, size, layout.icons, layout.cell, from);
    log.note(`widget moved (${roomWanted}): ${from.x},${from.y} to ${spot.x},${spot.y}, ${spot.under} icons under`);
    roomWanted = '';
    saveSettings({ widgetPos: { x: spot.x, y: spot.y, display: display.id } });
    widget.setBounds({ x: spot.x, y: spot.y, ...size });
    tellGeometry(widget);
}

const widgetUp = () => !!widget && !widget.isDestroyed() && widget.isVisible();

/** Whether the person is looking at the desktop (where the widget is), rather than an app. */
function onDesktop() {
    if (!widgetReady || !widgetUp() || widgetAway || settings().widgetHiddenUntil > Date.now()) {
        return false;
    }
    const front = desk.foreground();
    return !!front && (front.desktop || front.hwnd === desk.handleOf(widget));
}


/** Puts the widget where, and as big as, the settings say, and tells its page. */
function placeWidget() {
    if (!widget || widget.isDestroyed()) {
        return;
    }
    const s = settings();
    widget.setBounds(widgetBounds(s));
    widget.webContents.send('fyx:widgetLayout', widgetLayout(s));
    tellGeometry(widget);
}

function showWidget() {
    widget.showInactive();
}

function createWidget() {
    clearTimeout(widgetTimer);
    placeFirstTime();
    const s = settings();
    // Put away for an hour: it comes back by itself when the hour is up.
    if (s.widgetHiddenUntil > Date.now()) {
        widgetTimer = setTimeout(() => (saveSettings({ widgetHiddenUntil: 0 }), settings().widget && createWidget()), s.widgetHiddenUntil - Date.now());
        widget?.isDestroyed() || widget?.hide();
        return;
    }
    if (widget && !widget.isDestroyed()) {
        placeWidget();
        widget.webContents.send('fyx:refresh');
        showWidget();
        return;
    }
    widgetReady = false;
    widgetAway = false;
    widget = new BrowserWindow({
        ...widgetBounds(s),
        show: false,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        skipTaskbar: true,
        hasShadow: false,
        fullscreenable: false,
        backgroundColor: '#00000000',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false },
    });
    // On the desktop before it is ever shown, so it never appears over an app first.
    desk.pin(widget);
    widget.loadFile(path.join(__dirname, 'ui', 'index.html'), { query: { widget: '1' } });
    widget.webContents.once('did-finish-load', async () => {
        widget.webContents.send('fyx:open', { mode: 'widget', auto: false, data: await today(), layout: widgetLayout(), shortcut: barKeys() });
        widgetReady = true;
        showWidget();
        tellGeometry(widget);
    });
    widget.on('blur', () => widgetKeyboard(false));
    // A page that stops answering or dies comes back by itself, with its data: never a dead widget on the desktop.
    widget.on('unresponsive', () => {
        log.note('widget page stopped answering: reloading');
        guard?.note('stuck', 'widget-unresponsive');
        reopenWidgetPage();
    });
    widget.webContents.on('render-process-gone', (_e, d) => {
        log.note(`widget page crashed (${d.reason}): reloading`);
        pageGone('widget', d.reason, reopenWidgetPage);
    });
    widget.webContents.on('console-message', (e, level, message) => {
        const kind = typeof e?.level === 'string' ? e.level : level;
        if (kind === 'error' || kind === 3) {
            log.note(`widget page error: ${e?.message ?? message}`);
        }
    });
    widget.on('closed', () => {
        widget = undefined;
        widgetReady = false;
        // Windows closes it with its owner when Explorer restarts: it comes back by itself, unless the person closed it.
        if (settings().widget && !widgetClosing && settings().widgetHiddenUntil <= Date.now()) {
            widgetTimer = setTimeout(createWidget, 2500);
        }
        widgetClosing = false;
    });
    clearInterval(iconTimer);
    iconTimer = setInterval(followIcons, 30_000);
    clearInterval(deskTimer);
    deskTimer = setInterval(followDesk, 200);
}

/** Kept, because a notification that is collected no longer hears the press. */
let offNote = null;

/** Fyx or its widget has gone off: said on the laptop, with one press to turn it back on. */
function tellOff(title, body, onPress) {
    if (TEST_HOME || DEMO || SNAPSHOT || !Notification.isSupported()) {
        return;
    }
    offNote = new Notification({ silent: true, title, body });
    offNote.on('click', onPress);
    offNote.show();
}

const WIDGET_TRIES = [];
const WIDGET_WATCH = 20 * 1000;
const WIDGET_TRIES_WINDOW = 10 * 60 * 1000;
let widgetFailTold = 0;

/** The widget had to be brought back. Once is a hiccup nobody needs to hear about. Over and over, they are told. */
function noteWidgetRevived(why) {
    const now = Date.now();
    log.note(`widget brought back: ${why}`);
    WIDGET_TRIES.push(now);
    while (WIDGET_TRIES.length && now - WIDGET_TRIES[0] > WIDGET_TRIES_WINDOW) {
        WIDGET_TRIES.shift();
    }
    if (WIDGET_TRIES.length >= 3 && now - widgetFailTold > 60 * 60 * 1000) {
        widgetFailTold = now;
        tellOff('Your Fyx widget keeps stopping', 'Click here to turn it back on. You can also do it from the Fyx app.', () => (settings().widget ? createWidget() : widgetAction('back')));
    }
}

/** It should be there and is not: it comes back by itself, so it never just vanishes. */
function watchWidget() {
    if (TEST_HOME || DEMO || SNAPSHOT) {
        return;
    }
    setInterval(() => {
        const s = settings();
        if (!s.widget || s.widgetHiddenUntil > Date.now() || widgetClosing) {
            return;
        }
        if (!widget || widget.isDestroyed()) {
            noteWidgetRevived('it was gone');
            createWidget();
        } else if (widgetReady && !widget.isVisible()) {
            noteWidgetRevived('it was hidden');
            showWidget();
        }
    }, WIDGET_WATCH);
}

function reopenWidgetPage() {
    if (!widget || widget.isDestroyed()) {
        return;
    }
    noteWidgetRevived('its page stopped');
    widget.webContents.once('did-finish-load', async () => {
        widget.webContents.send('fyx:open', { mode: 'widget', auto: false, data: await today(), layout: widgetLayout(), shortcut: barKeys() });
    });
    widget.loadFile(path.join(__dirname, 'ui', 'index.html'), { query: { widget: '1' } });
}

/**
 * Keeps it where it belongs, whatever Windows did. With an app in front, it is behind the apps; with nothing but the
 * desktop in sight (Win+D, or everything minimised), it is lifted so it stays in view. It never guesses: a click on the
 * wallpaper with apps still showing lifts nothing.
 */
/** How long someone has to stay in an app, or on the home screen, before the widget follows: Alt+Tab passing through is not leaving. */
const AWAY_HOLD = 280;
// The test harness's own window is always in front: there the widget stays open unless a test moves it.
const AWAY_WORKS = !TEST_HOME;
let widgetAway = false;
let awayWant = false;
let awaySince = 0;

/**
 * On the home screen the widget is open. In an app it folds down in its own place, behind the apps: the widget never floats
 * over anything. The floating button is its own thing, with its own switch. Fyx's own windows, the taskbar and the Start menu
 * say nothing about where someone is.
 */
function noteHome(front, mine, except) {
    if (!AWAY_WORKS) {
        return;
    }
    // Off unless the person turns it on (0.8.26): it stays open where it is, behind the apps.
    if (settings().widgetFolds !== true) {
        if (widgetAway) {
            setWidgetAway(false);
        }
        return;
    }
    const passing = mine || !front.hwnd || !front.visible || desk.isShell(front.cls);
    const want = awayFor({ desktop: front.desktop, passing, appsShowing: () => desk.appsShowing(except) }, widgetAway);
    if (want === widgetAway) {
        awayWant = want;
        awaySince = 0;
    } else if (want !== awayWant || !awaySince) {
        awayWant = want;
        awaySince = Date.now();
    } else if (Date.now() - awaySince >= AWAY_HOLD) {
        setWidgetAway(want);
    }
}

function setWidgetAway(on) {
    widgetAway = on;
    awayWant = on;
    awaySince = 0;
    if (!widget || widget.isDestroyed()) {
        return;
    }
    if (on && winMode === 'wmenu' && win?.isVisible()) {
        widgetMenuClosedAt = Date.now();
        hide();
    }
    if (!on) {
        applyAutoSize();
    }
    widget.setIgnoreMouseEvents(on);
    watchPill(on);
    widget.webContents.send('fyx:away', { on });
    followFloat();
}

/** The pill's size on the page, and how far in the page starts inside the window. */
let pillBox = { width: 0, height: 0 };
const SHELL_PAD = 4;
const PILL_WATCH = 90;
let pillOver = false;
let pillWatch = 0;

/**
 * Folded, clicks go through the window to the desktop, except on the pill. Watched from here for the same reason as the
 * floating button: mouse moves forwarded to a click-through window did not wake it.
 */
function watchPill(on) {
    clearInterval(pillWatch);
    pillOver = false;
    if (!on) {
        return;
    }
    pillWatch = setInterval(() => {
        if (!widgetAway || !widgetUp()) {
            return;
        }
        const b = widget.getBounds();
        const p = screen.getCursorScreenPoint();
        const over = p.x >= b.x + SHELL_PAD && p.x < b.x + SHELL_PAD + pillBox.width && p.y >= b.y + SHELL_PAD && p.y < b.y + SHELL_PAD + pillBox.height;
        if (over !== pillOver) {
            pillOver = over;
            widget.setIgnoreMouseEvents(!over);
            widget.webContents.send('fyx:pillOver', over);
        }
    }, PILL_WATCH);
}

/** What the page last said about fitting: whether words had to be left out, and how much there is to show. */
let fitWish = { tight: false, things: 0 };

/** Auto: the size only ever changes as it opens on the home screen, never while someone is looking at it. */
function applyAutoSize() {
    const s = settings();
    if (s.widgetSize !== 'auto' || s.widgetMin) {
        return;
    }
    const want = fitWish.tight || fitWish.things >= 6 ? 'l' : 'm';
    if (want !== (s.widgetAutoNow === 'l' ? 'l' : 'm')) {
        saveSettings({ widgetAutoNow: want });
        placeWidget();
    }
}

function followDesk() {
    if (!widgetUp()) {
        return;
    }
    const front = desk.foreground();
    if (!front) {
        return;
    }
    const me = desk.handleOf(widget);
    const own = [win, captureWin, floater].map((w) => (w && !w.isDestroyed() ? desk.handleOf(w) : 0));
    noteHome(front, front.hwnd === me || own.includes(front.hwnd), [me, ...own]);
    if (front.hwnd === me || own.includes(front.hwnd)) {
        // Coming back from Fyx to the same app has to count too: being pressed can have raised it.
        lastFront = 0;
        return;
    }
    if (roomWanted && !front.desktop) {
        makeRoomNow();
    }
    if (front.desktop) {
        const apps = desk.appsShowing([me, ...own]);
        if (!deskLifted && !apps) {
            desk.lift(widget);
            deskLifted = true;
        } else if (deskLifted && apps) {
            // An app opened without taking the focus.
            desk.toBack(widget);
            deskLifted = false;
        }
        lastFront = 0;
        return;
    }
    // Whatever raised it, it never stays above the app in use.
    if (deskLifted || front.hwnd !== lastFront || desk.isAbove(widget, front.hwnd)) {
        desk.toBack(widget);
        deskLifted = false;
        lastFront = front.hwnd;
    }
}

/**
 * The widget takes the keyboard only while the person is typing in it; if it always could, Windows would hand it the focus
 * on Show Desktop, and Win+D could then no longer bring the apps back.
 */
function widgetKeyboard(on) {
    if (!widget || widget.isDestroyed()) {
        return;
    }
    desk.letKeyboard(widget, !!on);
    if (on) {
        widget.focus();
    }
}

function destroyWidget() {
    clearTimeout(widgetTimer);
    clearInterval(iconTimer);
    clearInterval(deskTimer);
    if (widget && !widget.isDestroyed()) {
        widgetClosing = true;
        widget.close();
    }
    widget = undefined;
    widgetReady = false;
}

/** The widget's own buttons: minimise, size, lock, a free spot, its look, away for an hour, close. */
function widgetAction(action, value) {
    if (action === 'min' || action === 'restore') {
        saveSettings({ widgetMin: action === 'min' });
        morphWidget();
        return true;
    } else if (action === 'size' && ['s', 'm', 'l', 'auto'].includes(value)) {
        saveSettings({ widgetSize: value, widgetMin: false, widgetSizeChosen: true });
        morphWidget(true);
        buildTrayMenuSoon();
        return true;
    } else if (action === 'minstyle') {
        // Minimised as the island at the top of the desktop, or as the pill where it was.
        saveSettings({ widgetMinStyle: value === 'pill' ? 'pill' : 'island' });
        if (settings().widgetMin) {
            morphWidget();
        }
        return true;
    } else if (action === 'fold') {
        saveSettings({ widgetFolds: value !== 'off' });
        return true;
    } else if (action === 'breathe') {
        hide();
        widget?.webContents.send('fyx:breathe');
        return true;
    } else if (action === 'lock') {
        saveSettings({ widgetLocked: !settings().widgetLocked });
        buildTrayMenuSoon();
        refreshSoon();
    } else if (action === 'freespot') {
        moveToFreeSpot(true);
        return true;
    } else if (action === 'look') {
        saveSettings({ widgetLook: WIDGET_LOOKS.has(value) ? value : 'classic' });
        refreshSoon();
        sendFloat();
        // Its colours take a moment the first time.
        if (value === 'wallpaper') {
            void wallColors().catch(() => undefined).then(() => {
                refreshSoon();
                sendFloat();
            });
        }
        return true;
    } else if (action === 'accent') {
        saveSettings({ accent: /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : 'auto' });
        refreshSoon();
        sendFloat();
        return true;
    } else if (action === 'hour') {
        saveSettings({ widgetHiddenUntil: Date.now() + 60 * 60 * 1000 });
        createWidget();
        return true;
    } else if (action === 'back') {
        saveSettings({ widgetHiddenUntil: 0, widget: true });
        createWidget();
        return true;
    } else if (action === 'close') {
        saveSettings({ widget: false });
        destroyWidget();
        noteUsage();
        tellOff('Your Fyx widget is off', 'Click here to turn it back on. You can also do it from the Fyx app or the tray icon.', () => widgetAction('back'));
        return true;
    } else {
        return false;
    }
    placeWidget();
    return true;
}

/**
 * The popup over an app and the widget beside it would be two of Fyx: the widget fades out (and lets clicks through)
 * while the popup is up in the same corner. Fading, not hiding, keeps it in its place on the desktop.
 */
function makeRoomForCard() {
    const a = widgetUp() && widget.getBounds();
    const b = win.getBounds();
    if (a && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
        widget.webContents.send('fyx:fade', true);
        widget.setIgnoreMouseEvents(true);
        widgetForCard = true;
    }
}

function widgetBack() {
    if (widgetForCard && widget && !widget.isDestroyed()) {
        widget.setIgnoreMouseEvents(widgetAway);
        widget.webContents.send('fyx:fade', false);
        // While faded it missed the changes made on the card.
        widget.webContents.send('fyx:refresh');
    }
    widgetForCard = false;
}

// ---- The floating button: Fyx over any app, like AssistiveTouch. The person's to have or not. ----
let floater;
let floatOpen = false;
let floatDragging = false;
let floatDragTimer;
let floatAnim;
let floatTimer;
let floatOutside;
let floatPointer;
let floatOver = false;
// Tucked into the edge when not in use: just a sliver shows, and clicks pass through it to whatever is there.
// Half a minute untouched before it tucks into its handle: at 7 seconds it seemed to disappear by itself (23 Nov).
const TUCK_AFTER = 30_000;
const TUCK_WAKE = 220;
const TUCK_STRIP = 24;
/** How long the pill stays open before it folds to the sphere, and how much of the edge wakes it. */
const PILL_SHOWS = 12000;
const PILL_STRIP = 64;
let floatTucked = false;
let floatUsedAt = Date.now();
let floatAtEdgeSince = 0;
let floatState = '';
let floatKeepOut = { tuck: true, left: false };
let floatMenuHeight = 214;
let floatAnchor = { h: 'right', v: 'top' };
const floatUp = () => !!floater && !floater.isDestroyed();

function floatDisplay() {
    const id = settings().floatPos?.display;
    return screen.getAllDisplays().find((d) => d.id === id) || screen.getPrimaryDisplay();
}

/** The floating island (0.8.33): in the middle of the top of the screen, over any app, room below it to open up. */
// Tall enough for the island's fullest card (Fyx's own: note, today, timer, volume, the stack's dots and a first-time hint).
const FLOAT_ISLAND = { width: 480, height: 320 };
const ISLAND_DWELL = 450;
/** In the island's lower half, this short rest opens it (the upper half is left to the tabs). */
const ISLAND_LOWER_REST = 150;
/** Opened by itself, it says it for this long, then folds back small with a badge; pointed at, it opens again. */
const ISLAND_ANNOUNCE = 6000;
let islandRest = 0;
let islandGhost = false;
let islandAnnounce = { key: '', at: 0 };
let islandOpenNow = false;
const floatIsland = (s = settings()) => s.floatStyle === 'island';
/** With the island chosen, everything Fyx says comes through it (the owner, 23 Nov: one sleek place, not buttons everywhere). */
let islandMoment = null;
let islandReply = null;
/** The island has said where it is once since Fyx started. */
let islandPeeked = false;
/** Pressed open beside VS Code: the task's controls stay open until pressed again (0.8.44, the owner, 28 Nov). */
let islandPinned = false;
/** What is playing (lib/media.js), the island's own size (from its page), and "just the basics" (no mail or moments). */
let mediaNow = null;
/** The focus timer running in Fyx's card, for the island (0.8.49): { endsAt, total, paused, left, task } or null. */
let focusNow = null;
/** The island's own timer (0.8.54): { endsAt, total, paused, left, task, own } while it runs, { done, at } once it ends. */
let islandTimer = null;
/** How long "Timer done" stays on the island. */
const TIMER_DONE_MS = 15_000;
setInterval(() => {
    if (islandTimer && !islandTimer.paused && !islandTimer.done && Date.now() >= islandTimer.endsAt) {
        islandTimer = { ...islandTimer, done: true, at: Date.now(), seenAt: 0 };
        keepTimer();
        // Nobody can see the island (a full-screen app, or hidden for a while): a quiet note says it, with no sound.
        if (!(floatUp() && floater.isVisible())) {
            try {
                new Notification({ silent: true, title: 'Timer done', body: islandTimer.task }).show();
            } catch {
                // No notifications here: the island says it when it is back.
            }
        }
        sendFloat();
    } else if (islandTimer?.done) {
        // "Timer done" stays until it has been in sight 15 seconds (0.8.60: it used to go while nobody could see it),
        // and goes after half an hour whatever happens.
        const seen = floatUp() && floater.isVisible() && floatIsland();
        if (seen && !islandTimer.seenAt) {
            islandTimer = { ...islandTimer, seenAt: Date.now() };
        }
        if ((islandTimer.seenAt && Date.now() - islandTimer.seenAt > TIMER_DONE_MS) || Date.now() - islandTimer.at > 30 * 60_000) {
            islandTimer = null;
            keepTimer();
            sendFloat();
        }
    }
}, 1000);

/** The island's timer is kept in the settings, so a restart of Fyx does not lose it (0.8.60). */
function keepTimer() {
    saveSettings({ islandTimer: islandTimer && !islandTimer.done ? islandTimer : null });
}

/** At start: a timer still running goes on; one that ended while Fyx was closed says so, once; an old one is dropped. */
function restoreTimer() {
    const saved = settings().islandTimer;
    if (!saved || !saved.own) {
        return;
    }
    if (saved.paused || saved.endsAt > Date.now()) {
        islandTimer = saved;
        guard?.note('timer', 'restored');
    } else if (Date.now() - saved.endsAt < 10 * 60_000) {
        islandTimer = { ...saved, task: `${saved.task}, ended while Fyx was closed`, done: true, at: Date.now(), seenAt: 0 };
        guard?.note('timer', 'ended-while-closed');
    }
    saveSettings({ islandTimer: null });
}
/** Where in Fyx's own code an error came from, for the log (29 Nov: "reading 'isDestroyed'" with nothing to find it by). */
function errorAt(error) {
    const at = errorWhere(error);
    return at ? ` (at ${at})` : '';
}

/** The place in Fyx's own code an error came from, "main.js:4123", or nothing. */
function errorWhere(error) {
    const line = String(error?.stack || '')
        .split('\n')
        .find((l) => /(?:main|preload|lib[/\\][\w-]+)\.js:\d+/.test(l) && !/node_modules/.test(l));
    const at = line && /((?:main|preload|lib[/\\][\w-]+)\.js:\d+)/.exec(line);
    return at ? at[1].replace(/\\/g, '/') : '';
}

/** Fyx's silent guard (lib/guard.js): its rules are in startGuardWatch and where each trouble is met. */
let guard = null;
let pointerSlowUntil = 0;
let pointerTick = 0;
let floatDragStartedAt = 0;

/** A page that stopped is reloaded, but not over and over: the third time in ten minutes it rests five minutes first. */
function pageGone(name, reason, reload) {
    guard?.note('crash', `${name}:${reason}`);
    if (guard?.burst(`crash:${name}`, 2, 10 * 60_000)) {
        guard.note('loop', `${name}-crash`);
        log.note(`${name} page keeps stopping: resting five minutes before the next try`);
        setTimeout(reload, 5 * 60_000);
        return;
    }
    reload();
}

/**
 * The guard's watch (0.8.60), once a second and every half minute: Fyx's own loop falling behind, a drag that never
 * ended, the island off every screen, a page grown too large. Each is put right by itself and noted.
 */
function startGuardWatch() {
    let last = Date.now();
    setInterval(() => {
        const t = Date.now();
        const lag = t - last - 1000;
        last = t;
        // Behind by more than a second and a half, three times in two minutes: the pointer is followed less often a while.
        if (lag > 1500 && guard?.burst('lag', 2, 120_000)) {
            guard.note('lag', 'main');
            pointerSlowUntil = t + 120_000;
        }
        // A drag whose end never came (the button let go where no window heard it): it ends, and the island goes home.
        if (floatDragging && floatDragStartedAt && t - floatDragStartedAt > 20_000 && !desk.mouseDown()) {
            clearInterval(floatDragTimer);
            floatDragging = false;
            floatDragStartedAt = 0;
            if (floatUp()) {
                floater.setBounds(floatHome());
            }
            guard?.note('stuck', 'island-drag');
        }
    }, 1000).unref?.();
    setInterval(() => {
        // A monitor unplugged can leave the island where no screen is: back to the top middle.
        if (floatUp() && floater.isVisible() && !floatDragging) {
            const b = floater.getBounds();
            const seen = screen.getAllDisplays().some(({ workArea: a }) => b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y);
            if (!seen) {
                floater.setBounds(floatHome());
                guard?.note('offscreen', 'island');
            }
        }
        // A page grown past 600 MB is reloaded while nobody is using it.
        const metrics = app.getAppMetrics();
        const big = (w) => {
            const pid = w.webContents.getOSProcessId();
            return ((metrics.find((x) => x.pid === pid)?.memory?.workingSetSize || 0) / 1024) > 600;
        };
        if (floatUp() && !floatOver && !floatOpen && big(floater)) {
            guard?.note('memory', 'island');
            floater.webContents.once('did-finish-load', () => {
                contrastSent = '';
                sendFloat();
            });
            floater.webContents.reload();
        }
        if (widget && !widget.isDestroyed() && !widget.isFocused() && big(widget)) {
            guard?.note('memory', 'widget');
            reopenWidgetPage();
        }
    }, 30_000).unref?.();
}

/**
 * The weather on the island's clock (0.8.63, the owner: "greet, weather, time, date"), from Open-Meteo (free, no key),
 * for the city the person typed in Settings: looked up once, then the weather every 30 minutes while Fyx runs. With no
 * city set nothing is asked of anyone.
 */
let weatherNow = null;
let weatherAt = 0;
async function refreshWeather(force = false) {
    const s = settings();
    const city = String(s.weatherCity || '').trim();
    if (!city) {
        weatherNow = null;
        return;
    }
    if (!force && Date.now() - weatherAt < 30 * 60_000) {
        return;
    }
    weatherAt = Date.now();
    try {
        let place = s.weatherPlace;
        if (!place || place.city !== city) {
            const found = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`, { signal: AbortSignal.timeout(8000) })).json();
            const hit = found?.results?.[0];
            if (!hit) {
                weatherNow = { missing: true, place: city };
                sendFloat();
                return;
            }
            place = { city, lat: hit.latitude, lon: hit.longitude, name: hit.name };
            saveSettings({ weatherPlace: place });
        }
        const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code,is_day&timezone=auto`, { signal: AbortSignal.timeout(8000) })).json();
        const c = w?.current;
        weatherNow = c && Number.isFinite(c.temperature_2m) ? { temp: Math.round(c.temperature_2m), code: Number(c.weather_code) || 0, day: c.is_day !== 0, place: place.name } : null;
        sendFloat();
    } catch {
        // Offline: the clock shows no weather until the next try.
    }
}
setInterval(() => void refreshWeather(), 5 * 60_000).unref?.();
setTimeout(() => void refreshWeather(), 20_000);

/**
 * The resting island's words when nothing is live (0.8.62, the owner: "instead of 0/17, a better greeting"): a hello for
 * the time of day, with the person's first name when it is short enough to sit whole on the pill.
 */
function islandHello(now = new Date()) {
    const h = now.getHours();
    const part = h < 5 ? '' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : '';
    const name = String(settings().myName || knownName || '').trim().split(/\s+/)[0] || '';
    const fits = name && name.length <= 9;
    if (!part) {
        return fits ? `Hi ${name}` : 'Hi there';
    }
    return fits ? `${part[0].toUpperCase()}${part.slice(1)}, ${name}` : `Good ${part}`;
}

/** "2 min", "30 sec", "1 hr 30 min". */
function timerWords(total) {
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h ? `${h} hr` : '', m ? `${m} min` : '', s ? `${s} sec` : ''].filter(Boolean).join(' ') || '0 sec';
}

/**
 * The island's timer, from its buttons or from words ("2 min timer", "pause the timer"). Says how it went, so the bar
 * never claims a timer that is not there (29 Nov: the model told the owner to look for it in the system tray).
 */
function timerDo(what, seconds = 0) {
    let out;
    if (what === 'start' && seconds >= 5) {
        const total = Math.min(3 * 60 * 60, Math.round(seconds));
        const ms = total * 1000;
        islandTimer = { endsAt: Date.now() + ms, total: ms, paused: false, left: 0, task: `${timerWords(total)} timer`, own: true };
        out = { ok: true, text: `${timerWords(total)} timer started${floatIsland() ? ' on the island' : ''}` };
    } else if (what === 'pause' && islandTimer && !islandTimer.paused && !islandTimer.done) {
        islandTimer = { ...islandTimer, left: Math.max(0, islandTimer.endsAt - Date.now()), paused: true };
        out = { ok: true, text: 'Timer paused' };
    } else if (what === 'resume' && islandTimer?.paused) {
        islandTimer = { ...islandTimer, endsAt: Date.now() + islandTimer.left, paused: false };
        out = { ok: true, text: 'Timer going again' };
    } else if (what === 'stop' && islandTimer) {
        islandTimer = null;
        out = { ok: true, text: 'Timer stopped' };
    } else {
        out = { ok: false, text: 'No timer is running' };
    }
    keepTimer();
    sendFloat();
    return out;
}

/**
 * The computer's volume: a level from 0 to 100, a step up or down, or mute on or off. Written for the media reader, which
 * sets it through Windows' own sound settings (the volume keys would pop up Windows' volume box over everything).
 */
function soundDo({ level, step, mute } = {}) {
    if (!stopMedia) {
        return { ok: false, text: 'The volume is not reachable here' };
    }
    const now = mediaNow?.volume;
    let line;
    let text;
    if (mute !== undefined) {
        line = `mute ${mute ? 'on' : 'off'}`;
        text = mute ? 'Sound off' : 'Sound on';
    } else {
        const to = Math.round(Math.max(0, Math.min(100, Number.isFinite(level) ? level : (now ?? 50) + (step || 0))));
        line = `volume ${to}`;
        text = `Volume ${to}%`;
        // Seen on the island at once; the reader's next line confirms it.
        if (mediaNow) {
            mediaNow = { ...mediaNow, volume: to, muted: false };
        }
    }
    try {
        fs.writeFileSync(path.join(app.getPath('userData'), 'fyx-sound-cmd.txt'), line);
    } catch (error) {
        return { ok: false, text: `I couldn't change the volume: ${error.message}` };
    }
    if (mute !== undefined && mediaNow) {
        mediaNow = { ...mediaNow, muted: mute };
    }
    sendFloat();
    return { ok: true, text };
}

/** The music or video playing: play and pause press the key only when it would do what was asked. */
function mediaDo(what) {
    const m = mediaShown();
    if (what === 'play' || what === 'pause') {
        if (!m) {
            return { ok: false, text: 'Nothing is playing on this computer' };
        }
        if ((what === 'play' && m.playing) || (what === 'pause' && !m.playing)) {
            return { ok: true, text: what === 'play' ? 'Already playing' : 'Already paused' };
        }
        desk.mediaKey('playpause');
        return { ok: true, text: what === 'play' ? `Playing ${m.title}` : `Paused ${m.title}` };
    }
    if (what === 'mute') {
        return soundDo({ mute: !mediaNow?.muted });
    }
    desk.mediaKey(what);
    return { ok: true, text: { next: 'Next track', prev: 'Previous track' }[what] || 'Done' };
}

let stopMedia = null;
let islandBox = null;
const islandQuiet = (s = settings()) => s.islandQuiet === true;
const mediaShown = () => (mediaNow && mediaNow.title && (mediaNow.playing || mediaNow.paused) ? mediaNow : null);

function startMedia() {
    if (stopMedia || COMPANION || SNAPSHOT || DEMO || process.platform !== 'win32') {
        return;
    }
    // The reader lives inside the app's own archive and is copied out to run: a script in the unpacked folder would not
    // arrive with a small update, which swaps the archive only (on 23 Nov it never started for that reason).
    let script;
    try {
        script = path.join(app.getPath('userData'), 'fyx-media-reader.ps1');
        fs.writeFileSync(script, fs.readFileSync(path.join(__dirname, 'lib', 'media-reader.ps1')));
    } catch (error) {
        log.note(`media reader not started: ${error.message}`);
        return;
    }
    stopMedia = watchMedia(script, (m) => {
        // When this came, so the island can move the track's time on between reports.
        const before = mediaNow;
        const same = !!m && !!before && before.title === m.title;
        // Paused since when: after a little while the island lets other things come forward (0.8.55).
        const pausedSince = m?.paused ? (same && before.paused ? before.pausedSince : Date.now()) : undefined;
        // A paused browser tab reports its place as 0:00; keep where it was (the owner's picture, 29 Nov).
        const position = same && m.paused && !m.position && before.position ? Math.min(m.end || Infinity, before.position + (before.playing && before.at ? (Date.now() - before.at) / 1000 : 0)) : m?.position;
        mediaNow = m ? { ...m, ...(position !== undefined ? { position } : {}), ...(pausedSince ? { pausedSince } : {}), at: Date.now() } : m;
        if (floatIsland()) {
            sendFloat();
        }
    }, () => guard?.note('restart', 'media-reader'));
}

function floatHome() {
    const s = settings();
    if (floatIsland(s)) {
        const area = floatDisplay().workArea;
        // Top middle, or where along the top the person slid it (0.8.56): islandAt is 0 at the left, 1 at the right.
        const at = Number.isFinite(s.islandAt) ? Math.max(0, Math.min(1, s.islandAt)) : 0.5;
        return { x: Math.round(area.x + (area.width - FLOAT_ISLAND.width) * at), y: area.y + 2, ...FLOAT_ISLAND };
    }
    // While it shows an important mail it is a pill, wide enough for who sent it and what it is about.
    return buttonBounds(s.floatPos, buttonBox(floatSize(s), floatFlash ? 'bar' : s.floatStyle), floatDisplay().workArea);
}

/**
 * An important mail, said on the button while you work in another app (the owner, 14 Nov: "it should show the text by
 * the icon, which feels lively"): it slides out as a pill with what the mail is and its subject for 15 seconds; a click
 * opens that mail. Never over a full-screen app, and never while its menu is open.
 */
let floatFlash = null;
let floatFlashTimer = 0;
const FLASH_FOR = 15_000;

function flashOnFloat(mail) {
    if (!floatUp() || floatHidden(settings(), Date.now(), floatHiddenNow) || floatOpen) {
        return;
    }
    clearTimeout(floatFlashTimer);
    floatFlash = { title: mail.headline || 'Important mail', text: mail.subject || '', uid: mail.uid };
    floatUsedAt = Date.now();
    setFloatTuck(false);
    if (floater.isVisible()) {
        floater.setBounds(floatHome());
    }
    sendFloat();
    floatFlashTimer = setTimeout(endFloatFlash, FLASH_FOR);
}

function endFloatFlash() {
    clearTimeout(floatFlashTimer);
    if (!floatFlash) {
        return;
    }
    floatFlash = null;
    if (floatUp() && floater.isVisible() && !floatOpen && !floatDragging) {
        floater.setBounds(floatHome());
    }
    sendFloat();
}

/** What matters now, in a line: what Fyx decided if it has, otherwise the next to-do. */
function floatLine(list) {
    const said = lastToday?.decision?.line;
    return said ? [said.plain, said.bold].filter(Boolean).join(' ') : list.find((t) => !t.done)?.text || '';
}

let floatBunchUntil = 0;
let floatBunched = null;
function sendFloat(now) {
    if (Date.now() < floatBunchUntil) {
        if (!floatBunched) {
            floatBunched = setTimeout(() => {
                floatBunched = null;
                sendFloatNow();
            }, 50);
        }
        return;
    }
    if (guard?.burst('sendFloat', 80, 1000)) {
        floatBunchUntil = Date.now() + 10_000;
        guard.note('loop', 'island-redraw');
    }
    sendFloatNow(now);
}

function sendFloatNow(now = currentTask(readLive(FILES.live))) {
    if (!floatUp()) {
        return;
    }
    const s = settings();
    // Beside VS Code it never slides out past the edge: a sliver there read as Fyx gone (the owner, 22 Nov).
    floatKeepOut = { tuck: s.floatTuck !== false && !COMPANION && !floatIsland(s), left: s.floatPos?.edge === 'left', pill: s.floatStyle === 'bar' };
    companionStatus = now.status || null;
    // Something changed with the agent: it comes out to say so.
    const agentState = now.status?.state || '';
    if (agentState !== floatState) {
        floatState = agentState;
        floatUsedAt = Date.now();
        setFloatTuck(false);
    }
    // The island announces something new (a mail, a moment, an OK) opened up, then folds after six seconds (the owner,
    // 23 Nov: it covered the tabs behind it). Its first question stays open until answered.
    const isle = floatIsland(s);
    const announceKey = !isle ? '' : !s.islandAsked ? 'ask' : floatFlash && !islandQuiet(s) ? `f:${floatFlash.uid || floatFlash.title}` : islandMoment && !islandQuiet(s) ? `m:${islandMoment.id}` : now.status?.state === 'waiting' ? `w:${now.status.approval?.id || now.key}` : '';
    if (announceKey !== islandAnnounce.key) {
        islandAnnounce = { key: announceKey, at: Date.now() };
        if (announceKey && announceKey !== 'ask') {
            setTimeout(() => sendFloat(), ISLAND_ANNOUNCE + 60);
        }
    }
    const folded = !!announceKey && announceKey !== 'ask' && Date.now() - islandAnnounce.at > ISLAND_ANNOUNCE;
    const replying = isle && islandReply && islandReply.until > Date.now();
    // Pressed open (beside VS Code): it stays open as the task's controls until pressed again (0.8.44).
    // A finished timer opens the card with its OK (0.8.54), so the OK is where the pointer can reach it.
    islandOpenNow = isle && ((!!announceKey && !folded) || !!replying || islandPinned || !!islandTimer?.done);
    const list = todos();
    const midnight = new Date().setHours(0, 0, 0, 0);
    const done = list.filter((t) => t.done && (t.doneAt || 0) >= midnight).length;
    floater.webContents.send('fyx:float', {
        // Beside VS Code it is Material's button, solid (the owner, 22 Nov: the glass sphere at 70% did not look modern).
        open: floatOpen, ...floatAnchor, now, theme: widgetLook(s), palette: wallPalette, corners: s.corners, accent: s.accent || 'auto', color: COMPANION ? 'material' : s.floatColor, style: floatIsland(s) ? 'island' : floatFlash ? 'bar' : s.floatStyle, moment: floatIsland(s) && !islandQuiet(s) ? islandMoment : null, ask: floatIsland(s) && !s.islandAsked, media: floatIsland(s) ? mediaShown() : null, folded, reply: floatIsland(s) && islandReply && islandReply.until > Date.now() ? islandReply : null, size: buttonBox(floatSize(s), 'icon').width - PAD * 2, barWidth: BAR, opacity: floatFlash || COMPANION || floatIsland(s) ? 100 : s.floatOpacity, flash: floatIsland(s) && islandQuiet(s) ? null : floatFlash,
        done, total: done + list.filter((t) => !t.done).length, barKeys: barKeys(), line: floatLine(list), companion: COMPANION, pinned: islandPinned, hi: islandHello(), you: (() => { const n = String(settings().myName || knownName || '').trim().split(/\s+/)[0] || ''; return n.length <= 9 ? n : ''; })(), islandName: settings().islandName || 'Fyx', weather: floatIsland(s) ? weatherNow : null, show: islandShowView(), todos: list.filter((t) => !t.done).slice(0, 4).map((t) => ({ id: t.id, text: String(t.text || '').slice(0, 70), due: t.dueAt || 0 })), islandFace: (islandFaceNow = ['dot', 'square', 'orb', 'name', 'soft', 'robot'].includes(settings().islandFace) ? settings().islandFace : 'dot'), sound: floatIsland(s) && mediaNow && mediaNow.volume !== undefined ? { volume: mediaNow.volume, muted: !!mediaNow.muted } : null, focus: floatIsland(s) ? islandTimer || focusNow : null,
    });
}

/** The button's size: the person's, and beside VS Code the medium one, 44 px (the owner, 22 Nov: "don't keep a big icon"). */
const floatSize = (s = settings()) => (COMPANION ? 's' : s.floatSize);

/** One Fyx at a time, and never in the way: not over a full-screen app, the open card, or the desktop where the widget is. */
function floatWanted() {
    const s = settings();
    // Put away by the person: now, for a while, or until switched back on (lib/capture.js floatHidden). Fyx beside VS Code
    // is its orb whatever the full app's switch says (there is no full app here to turn it on).
    const away = floatHidden(s, Date.now(), floatHiddenNow);
    if (away && !(COMPANION && away.how === 'off')) {
        return false;
    }
    if (floatOpen || floatDragging) {
        return true;
    }
    // Beside VS Code it runs from the start but shows only around a task: at work, waiting for an OK, and a minute after it
    // ends (the owner, 28 Nov: "launched when VS Code is on, but only visible when a task started"). Pressed open, it stays.
    if (COMPANION && !islandPinned && !companionTaskShown()) {
        return false;
    }
    // Fyx's card open: the floating button goes (it sat where the card opens), the island stays at the top (the owner,
    // 29 Nov: after installing, the card opened and the island never showed). A screen grab puts either away.
    if ((win && !win.isDestroyed() && win.isVisible() && !floatIsland(s)) || (captureWin && !captureWin.isDestroyed())) {
        return false;
    }
    // It stays on the desktop too: hiding whenever the desktop came forward read as Fyx vanishing at random (the owner, 23
    // Nov). Only a full-screen app, its own card or a screen grab put it away.
    return !fullscreenFront();
}

/**
 * Round the button clicks reach the app underneath; on it, they reach the button. Watched from here, because the mouse
 * moves Windows was to forward to a click-through window did not wake it, and every click on it went straight through.
 */
/** The island's face as last sent, so the pointer loop never reads the settings file (0.8.59). */
let islandFaceNow = 'dot';
let botLookSent = '';

/** Which cards the person lets ride in the island's stack (0.8.67): all on until one is turned off in the edit panel. */
const ISLAND_SHOW_KEYS = ['media', 'todos', 'clock', 'weather', 'mail', 'moments'];
function islandShowView() {
    const s = settings().islandShow || {};
    const out = {};
    for (const key of ISLAND_SHOW_KEYS) {
        out[key] = s[key] !== false;
    }
    return out;
}

/**
 * The bot's eyes follow the pointer while it is near the island (0.8.59): where it is, as -1..1 across and down, sent only
 * when it changes by a tenth, and "none" once when the pointer goes away, so the eyes settle back.
 */
function botLook(b, p) {
    let look = 'none';
    if ((islandFaceNow === 'soft' || islandFaceNow === 'robot') && floatIsland() && floater.isVisible()) {
        const dx = p.x - (b.x + b.width / 2);
        const dy = p.y - (b.y + 20);
        if (Math.hypot(dx, dy) < 520) {
            const round = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 10) / 10;
            look = `${round(dx / 260)},${round(dy / 180)}`;
        }
    }
    if (look !== botLookSent) {
        botLookSent = look;
        floater.webContents.send('fyx:floatLook', look === 'none' ? null : look.split(',').map(Number));
    }
}

function followPointer() {
    if (!floatUp() || floatOpen || floatDragging) {
        return;
    }
    if (Date.now() < pointerSlowUntil && pointerTick++ % 3) {
        return;
    }
    const b = floater.getBounds();
    const p = screen.getCursorScreenPoint();
    botLook(b, p);
    const seen = floater.isVisible();
    // The island takes the mouse only on itself: the capsule at rest, the whole of it once opened up.
    const isle = floatIsland();
    // Only the island's own size takes the mouse (its page tells its size): never the empty window round it.
    // The resting line is small, so the room round it that takes the pointer is wider than the line (0.8.43, the owner:
    // "how will they know or interact every time").
    const cw = Math.min(b.width - 8, Math.max((islandBox?.w || 244) + 12, islandBox?.capH < 20 ? 160 : 0));
    // The thin line's area reaches up to the screen's edge, so a flick of the mouse to the top lands on it.
    const ch = Math.min(b.height - 8, (islandBox?.h || 50) + (islandBox?.capH < 20 ? 14 : 10));
    const inIsland = isle && seen && p.x >= b.x + (b.width - cw) / 2 && p.x < b.x + (b.width + cw) / 2 && p.y >= b.y && p.y < b.y + ch;
    // At rest the island sits over the apps' title bars (VS Code's search box, a browser's tabs): it takes the mouse only
    // once the pointer has rested on it a third of a second, so a quick click goes straight through to the app (23 Nov).
    // Opened up by itself (a moment, a mail, an OK), it takes it at once.
    islandRest = inIsland ? islandRest || Date.now() : 0;
    // Split in two (the owner's idea, 23 Nov): its upper half is the tabs' (it fades and never takes the click), its lower
    // half is Fyx's (a short rest there opens it). Once open, all of it is Fyx's until the pointer leaves.
    const capsule = islandBox?.capH || 44;
    // As a thin line at rest (0.8.40) there are no halves: resting on it a quarter second opens it, a quick click goes
    // through. As a capsule, its upper half is the tabs' and its lower half Fyx's.
    const line = capsule < 20;
    // The top 43% is the tabs' (0.8.57, the owner: "the top 40-45%"): there it goes half see-through and lets clicks by.
    const upper = !line && inIsland && p.y < b.y + 4 + capsule * 0.43;
    if (upper && !floatOver) {
        islandRest = 0;
    }
    const over = isle
        ? inIsland && (floatOver || (!upper && Date.now() - islandRest >= (line ? 250 : ISLAND_LOWER_REST)))
        : seen && !floatTucked && p.x >= b.x + PAD && p.x < b.x + b.width - PAD && p.y >= b.y + PAD && p.y < b.y + b.height - PAD;
    // Passing over it, the island fades almost away, so the tabs and title bar under it can be seen and clicked; resting
    // on it half a second brings it back, solid, for the person (the owner, 23 Nov: "it makes the tabs inaccessible").
    const ghost = isle && upper && !over;
    if (ghost !== islandGhost) {
        islandGhost = ghost;
        floater.webContents.send('fyx:floatGhost', ghost);
    }
    if (over !== floatOver) {
        floatOver = over;
        floater.setIgnoreMouseEvents(!over);
        floater.webContents.send('fyx:floatOver', over);
    }
    const now = Date.now();
    if (over || !seen) {
        floatUsedAt = now;
    }
    if (floatTucked) {
        // The pointer rests on the sliver, not just passing, and not dragging a scrollbar there: it slides out.
        const fromEdge = floatKeepOut.left ? p.x - b.x : b.x + b.width - 1 - p.x;
        const atEdge = fromEdge >= 0 && fromEdge < (floatKeepOut.pill ? PILL_STRIP : TUCK_STRIP) && p.y >= b.y + PAD && p.y < b.y + b.height - PAD && !desk.mouseDown();
        floatAtEdgeSince = atEdge ? floatAtEdgeSince || now : 0;
        if (floatAtEdgeSince && now - floatAtEdgeSince >= TUCK_WAKE) {
            floatUsedAt = now;
            setFloatTuck(false);
        }
    } else if (floatKeepOut.tuck && floatState !== 'waiting' && !floatFlash && now - floatUsedAt >= (floatKeepOut.pill ? PILL_SHOWS : TUCK_AFTER)) {
        setFloatTuck(true);
    }
}

function setFloatTuck(on) {
    if (on !== floatTucked && floatUp()) {
        floatTucked = on;
        floatAtEdgeSince = 0;
        floater.webContents.send('fyx:floatTuck', on);
    }
}

function followFloat() {
    if (!floatUp()) {
        return;
    }
    const want = floatWanted();
    if (want && (!floater.isVisible() || floatGoing)) {
        clearTimeout(floatGoing);
        floatGoing = undefined;
        floater.setBounds(floatHome());
        floater.showInactive();
        floater.moveTop();
        desk.keepPressable(floater);
        floater.webContents.send('fyx:floatIn');
    } else if (!want && floater.isVisible() && !floatGoing) {
        // It shrinks away before the window goes, as the pill comes out of the same place, instead of blinking out.
        floater.webContents.send('fyx:floatOut');
        floatGoing = setTimeout(() => {
            floatGoing = undefined;
            if (floatUp() && !floatWanted()) {
                floater.hide();
            }
        }, FLOAT_OUT_MS);
    }
    followContrast();
}
const FLOAT_OUT_MS = 170;

/**
 * What is behind the button or the island, read every two seconds while it rests, so it stands out from it: light over
 * a dark title bar, dark over a light page, a strong colour of its own over a strongly coloured one (0.8.43, the owner,
 * 28 Nov: on a black bar the island's dark line could not be seen). Never while it is open, pointed at or dragged.
 */
let contrastTick = 0;
let contrastSent = '';
function followContrast() {
    if (process.platform !== 'win32' || !floatUp() || !floater.isVisible() || floatOver || floatOpen || floatDragging) {
        return;
    }
    if (++contrastTick % 4) {
        return;
    }
    const b = floater.getBounds();
    const cx = b.x + b.width / 2;
    // The island's line sits at the top middle of its window: beside it and just under it. The button: all round it.
    const points = floatIsland()
        ? [-64, 64, -96, 96].map((dx) => ({ x: cx + dx, y: b.y + 8 })).concat([-34, 0, 34].map((dx) => ({ x: cx + dx, y: b.y + 24 })))
        : contrastPoints(b, 4);
    const pick = pickContrast(desk.screenColors(points.map((p) => screen.dipToScreenPoint({ x: Math.round(p.x), y: Math.round(p.y) }))));
    if (!pick) {
        return;
    }
    const said = `${pick.mode} ${pick.line} ${pick.edge}`;
    if (said !== contrastSent) {
        contrastSent = said;
        floater.webContents.send('fyx:floatContrast', pick);
    }
}
let floatGoing;

/** See desk.keepPressable: looked at all the time, because it is Windows and Chromium that lose it, and noted when it happens. */
function keepWindowsPressable() {
    for (const [name, w] of [['button', floater], ['widget', widget], ['card', win]]) {
        if (w && desk.keepPressable(w)) {
            log.note(`${name}: the mouse was not reaching it, put right`);
        }
    }
}

function closeFloatMenu(why = 'asked') {
    if (!floatOpen || !floatUp()) {
        return;
    }
    log.note(`button menu closed: ${why}`);
    floatOpen = false;
    floatUsedAt = Date.now();
    clearInterval(floatOutside);
    floatAnchor = { h: settings().floatPos?.edge === 'left' ? 'left' : 'right', v: 'top' };
    floatOver = false;
    floater.setIgnoreMouseEvents(true);
    floater.setBounds(floatHome());
    sendFloat();
}

function placeFloatMenu() {
    const opened = openBounds(floatHome(), settings().floatPos?.edge === 'left' ? 'left' : 'right', floatMenuHeight, floatDisplay().workArea);
    floatAnchor = { h: opened.h, v: opened.v };
    floater.setBounds(opened.bounds);
}

function openFloatMenu() {
    if (!floatUp()) {
        return;
    }
    log.note('button menu opened');
    floatOpen = true;
    placeFloatMenu();
    floater.setIgnoreMouseEvents(false);
    noteUsage({ floatOpens: 1 });
    sendFloat();
    // The menu never takes the keyboard from what the person is typing into; a click anywhere else closes it.
    const front = desk.foreground()?.hwnd;
    clearInterval(floatOutside);
    // The press that opened it is not a press outside it.
    desk.mouseDown();
    floatOutside = setInterval(() => {
        const b = floater.getBounds();
        const p = screen.getCursorScreenPoint();
        const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
        const down = desk.mouseDown() && !inside;
        if (down || desk.foreground()?.hwnd !== front) {
            closeFloatMenu(down ? 'a click elsewhere' : 'another window came forward');
        }
    }, 80);
}

/** Let go: it glides to the nearer side, and that is its place from now on. */
function settleFloat() {
    const from = floater.getBounds();
    const display = screen.getDisplayMatching(from);
    const place = { ...snapPlace(from, display.workArea), display: display.id };
    saveSettings({ floatPos: place });
    floatAnchor = { h: place.edge, v: 'top' };
    const to = buttonBounds(place, { width: from.width, height: from.height }, display.workArea);
    const started = Date.now();
    clearInterval(floatAnim);
    floatAnim = setInterval(() => {
        if (!floatUp()) {
            return clearInterval(floatAnim);
        }
        const t = Math.min(1, (Date.now() - started) / 180);
        const ease = 1 - (1 - t) ** 3;
        floater.setBounds({ x: Math.round(from.x + (to.x - from.x) * ease), y: Math.round(from.y + (to.y - from.y) * ease), width: from.width, height: from.height });
        if (t >= 1) {
            clearInterval(floatAnim);
            floatDragging = false;
            floatUsedAt = Date.now();
            sendFloat();
        }
        return undefined;
    }, 12);
}

function floatDrag(phase) {
    if (!floatUp()) {
        return;
    }
    // The island slides along the top edge only, and stays where it is let go (0.8.56, like a Mac's Spotlight remembering
    // its place): if it sits over something used often, it moves aside. Near the middle it snaps back to the middle.
    if (phase === 'island-start' || phase === 'island-end') {
        const b = floater.getBounds();
        const area = floatDisplay().workArea;
        clearInterval(floatDragTimer);
        if (phase === 'island-start') {
            const grab = screen.getCursorScreenPoint().x - b.x;
            floatDragging = true;
            floatDragStartedAt = Date.now();
            floatDragTimer = setInterval(() => {
                const x = Math.max(area.x, Math.min(area.x + area.width - b.width, screen.getCursorScreenPoint().x - grab));
                floater.setBounds({ x, y: b.y, width: b.width, height: b.height });
            }, 10);
        } else {
            const raw = (b.x - area.x) / Math.max(1, area.width - b.width);
            const at = Math.abs(raw - 0.5) < 0.08 ? 0.5 : Math.max(0, Math.min(1, raw));
            saveSettings({ islandAt: at });
            floater.setBounds(floatHome());
            floatDragging = false;
            floatUsedAt = Date.now();
            sendFloat();
        }
        return;
    }
    if (phase === 'start') {
        const b = floater.getBounds();
        const cursor = screen.getCursorScreenPoint();
        const grab = { x: cursor.x - b.x, y: cursor.y - b.y };
        floatDragging = true;
        floatDragStartedAt = Date.now();
        floatUsedAt = Date.now();
        clearInterval(floatAnim);
        clearInterval(floatDragTimer);
        floatDragTimer = setInterval(() => {
            const p = screen.getCursorScreenPoint();
            floater.setBounds({ x: p.x - grab.x, y: p.y - grab.y, width: b.width, height: b.height });
        }, 10);
    } else {
        clearInterval(floatDragTimer);
        settleFloat();
    }
}

function createFloat() {
    clearInterval(floatTimer);
    floatTimer = setInterval(followFloat, 500);
    clearInterval(floatPointer);
    floatPointer = setInterval(followPointer, 40);
    if (floatUp()) {
        sendFloat();
        return;
    }
    floatOpen = false;
    floater = new BrowserWindow({
        ...floatHome(),
        show: false,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        skipTaskbar: true,
        hasShadow: false,
        fullscreenable: false,
        focusable: false,
        alwaysOnTop: true,
        backgroundColor: '#00000000',
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false },
    });
    floater.setAlwaysOnTop(true, 'floating');
    // A new window each time it is made again (turned off and on, or after a crash): protected each time.
    protectWindow(floater);
    floatOver = false;
    floatTucked = false;
    floatUsedAt = Date.now();
    floater.setIgnoreMouseEvents(true);
    floater.loadFile(path.join(__dirname, 'ui', 'float.html'));
    floater.webContents.once('did-finish-load', () => {
        // A new page has no colours yet: the next reading is sent whatever it is.
        contrastSent = '';
        floatAnchor = { h: settings().floatPos?.edge === 'left' ? 'left' : 'right', v: 'top' };
        // The island says where it is when it first comes up, open for a few seconds, before it rests as a line, so the line
        // means something (0.8.43, the owner: "how will they know or interact every time as it switches to that line").
        if (floatIsland() && !COMPANION && !islandPeeked) {
            islandPeeked = true;
            islandReply = { title: 'Fyx is here', line: 'Point at me up here to open me', until: Date.now() + 5500 };
            setTimeout(() => sendFloat(), 5600);
        }
        sendFloat();
        followFloat();
    });
    // Only this window's own closing clears it: a button turned off and on at once (or made again after a crash) closes the
    // old window after the new one exists, and the old one's "closed" used to clear the new one, which then went untracked.
    const made = floater;
    floater.webContents.on('render-process-gone', (_e, d) => {
        log.note(`island page crashed (${d.reason}): reloading`);
        pageGone('island', d.reason, () => {
            if (made.isDestroyed()) {
                return;
            }
            made.webContents.once('did-finish-load', () => {
                contrastSent = '';
                sendFloat();
            });
            made.loadFile(path.join(__dirname, 'ui', 'float.html'));
        });
    });
    floater.on('closed', () => {
        if (floater === made) {
            floater = undefined;
            floatOpen = false;
        }
    });
}

function destroyFloat() {
    clearInterval(floatPointer);
    clearInterval(floatOutside);
    clearInterval(floatTimer);
    clearInterval(floatDragTimer);
    clearInterval(floatAnim);
    if (floatUp()) {
        floater.close();
    }
    floater = undefined;
    floatOpen = false;
    floatDragging = false;
}

/** Turns it on or off, and changes its shape, size, colour and how see-through it is: seen at once on the real button. */
/** "Hide now" from the tray: until it is shown again (the tray, Settings) or Fyx starts again. Never kept on disk. */
let floatHiddenNow = false;

function floatSet(patch = {}) {
    const next = {};
    if (typeof patch.float === 'boolean') {
        next.float = patch.float;
        next.floatHiddenUntil = 0;
        floatHiddenNow = false;
    }
    if (['icon', 'bar', 'island'].includes(patch.floatStyle)) {
        next.floatStyle = patch.floatStyle;
    }
    if (['s', 'm', 'l'].includes(patch.floatSize)) {
        next.floatSize = patch.floatSize;
    }
    if (['fyx', 'orb', 'material', 'accent', 'black', 'white'].includes(patch.floatColor)) {
        next.floatColor = patch.floatColor;
    }
    if ([100, 70, 45].includes(Number(patch.floatOpacity))) {
        next.floatOpacity = Number(patch.floatOpacity);
    }
    if (['on', 'off'].includes(patch.floatTuck)) {
        next.floatTuck = patch.floatTuck === 'on';
    }
    if (['dot', 'square', 'orb', 'name', 'soft', 'robot'].includes(patch.islandFace)) {
        next.islandFace = patch.islandFace;
    }
    // The name the island shows as its face, when its face is a name (0.8.63): a few letters, never empty.
    if (typeof patch.islandName === 'string') {
        next.islandName = patch.islandName.replace(/[<>]/g, '').trim().slice(0, 12) || 'Fyx';
    }
    // The city for the weather on the island's clock (0.8.63): nothing is asked of the weather service until one is set.
    if (typeof patch.weatherCity === 'string') {
        next.weatherCity = patch.weatherCity.replace(/[<>]/g, '').trim().slice(0, 60);
        next.weatherPlace = null;
        setTimeout(() => void refreshWeather(true), 50);
    }
    const s = saveSettings(next);
    // The island chosen or left while the widget is minimised: the widget's own minimised form changes with it.
    if (next.floatStyle && s.widgetMin) {
        morphWidget();
    }
    floatUsedAt = Date.now();
    setFloatTuck(false);
    if (!s.float) {
        destroyFloat();
    } else if (!floatUp()) {
        createFloat();
    } else {
        closeFloatMenu();
        floater.setBounds(floatHome());
        sendFloat();
        followFloat();
    }
    buildTrayMenuSoon();
    noteUsage();
    return true;
}

/** The menu's tiles: each does its one thing, and the menu gets out of the way. */
async function floatAct(action) {
    const now = currentTask(readLive(FILES.live));
    const leave = { talk: () => openBox({ hear: true }), mail: () => show('mail'), ask: () => openBox(), siri: () => openBox(), show: () => startCapture(), today: () => show('today'), settings: () => show('settings'), newtask: () => show('bar', false, false, { newTask: true }), vscode: () => agentAct('open', now.key) };
    if (action === 'flash') {
        const uid = floatFlash?.uid;
        const hello = floatFlash?.kind === 'hello';
        endFloatFlash();
        // The hello when VS Code opened: a press asks Fyx something, as the button's own press does.
        if (hello) {
            return openBox();
        }
        return show('mail', false, false, { mail: Number(uid) ? { view: 'opening', uid: Number(uid) } : { view: 'list' } });
    }
    // The island's own timer, as on a phone (0.8.54, the owner, 29 Nov: "add a timer like the iPhone's"): started from the
    // island's card (1, 5, 10 or 25 minutes), paused, gone on with or stopped there. It ends quietly: "Timer done" opens the
    // island for a while, with no sound.
    if (action.startsWith('timer:')) {
        const [, what, minutes] = action.split(':');
        timerDo(what, Number(minutes) * 60);
        return undefined;
    }
    // The island's timer buttons: done in the card, where the timer runs (0.8.49).
    if (action === 'focus:pause' || action === 'focus:resume' || action === 'focus:stop') {
        if (win && !win.isDestroyed()) {
            win.webContents.send('fyx:focusCmd', action.slice(6));
        }
        return undefined;
    }
    // Details in the island beside VS Code: the big card, for 12 seconds.
    if (action === 'card') {
        companionCardUntil = Date.now() + COMPANION_CARD_MS;
        lastAgent = '';
        void followAgent();
        setTimeout(() => void followAgent(), COMPANION_CARD_MS + 300);
        return undefined;
    }
    // Beside VS Code, a press on the island opens it as the task's controls, and a second press folds it (0.8.44).
    if (action === 'pin') {
        islandPinned = !islandPinned;
        sendFloat();
        return undefined;
    }
    if (action === 'toggle') {
        endFloatFlash();
        return floatOpen ? closeFloatMenu() : openFloatMenu();
    }
    if (action === 'close') {
        return closeFloatMenu();
    }
    // The island's first question: keep it, or no need (back to the small button at the side, island cleared).
    // The first question is how much the island tells, never whether it exists: "No need" took it away and that read as
    // it vanishing (the owner, 23 Nov). Just the basics: the agent and what is playing, no mail or moments.
    if (action === 'isle:keep' || action === 'isle:no') {
        saveSettings({ islandAsked: true, islandQuiet: action === 'isle:no' });
        islandMoment = action === 'isle:no' ? null : islandMoment;
        sendFloat();
        return undefined;
    }
    // The island's own edit panel (0.8.67): the face it wears, and which cards ride in its stack. floatSet re-sends for the face.
    if (action.startsWith('isle:face:')) {
        floatSet({ islandFace: action.slice('isle:face:'.length) });
        return undefined;
    }
    if (action.startsWith('isle:show:')) {
        const [, , key, onoff] = action.split(':');
        if (ISLAND_SHOW_KEYS.includes(key)) {
            saveSettings({ islandShow: { ...(settings().islandShow || {}), [key]: onoff === 'on' } });
            sendFloat();
        }
        return undefined;
    }
    // A double-click on the island takes it home, to the middle of the top (0.8.57).
    if (action === 'island:center') {
        saveSettings({ islandAt: 0.5 });
        if (floatUp() && floatIsland()) {
            floater.setBounds(floatHome());
        }
        sendFloat();
        return undefined;
    }
    // The island's volume (0.8.56): set straight through Windows' sound settings by the media reader, no volume keys.
    // A to-do ticked off on the island's To-dos card (0.8.62).
    if (action.startsWith('todo:done:')) {
        const id = action.slice('todo:done:'.length);
        saveTodos(todos().map((t) => (t.id === id ? { ...t, done: true, doneAt: Date.now() } : t)));
        refreshSoon();
        sendFloat();
        return undefined;
    }
    if (action.startsWith('vol:')) {
        const [, what, level] = action.split(':');
        if (what === 'set') {
            soundDo({ level: Number(level) });
        } else if (what === 'mute') {
            soundDo({ mute: !mediaNow?.muted });
        }
        return undefined;
    }
    // The island's mini controls: the keyboard's own media keys.
    if (action.startsWith('media:')) {
        desk.mediaKey(action.slice(6));
        return undefined;
    }
    // A moment's button on the island: "m:<what>".
    if (action.startsWith('m:') && islandMoment) {
        const key = `moment:${islandMoment.id}`;
        islandMoment = null;
        const out = await momentAct(key, action.slice(2));
        sendFloat();
        return out;
    }
    // Beside VS Code: the full Fyx's download, and Close, which ends it until VS Code starts it again.
    if (action === 'getfyx') {
        closeFloatMenu();
        return agentAct('get-fyx', now.key);
    }
    if (action === 'quit' && COMPANION) {
        return closeCompanion('orb');
    }
    if (leave[action]) {
        closeFloatMenu();
        // The button steps aside for the card straight away, not at its next look round.
        followFloat();
        return leave[action]();
    }
    if (action === 'hour' || action === 'hide2h' || action === 'tomorrow') {
        // Two hours from the × or the menu; "until tomorrow" is 7 in the morning of the next day.
        const morning = new Date();
        morning.setDate(morning.getDate() + 1);
        morning.setHours(7, 0, 0, 0);
        const until = action === 'tomorrow' ? morning.getTime() : Date.now() + (action === 'hour' ? 1 : 2) * 60 * 60 * 1000;
        saveSettings({ floatHiddenUntil: until });
        closeFloatMenu();
        buildTrayMenuSoon();
        return followFloat();
    }
    if (action === 'hidenow') {
        floatHiddenNow = true;
        closeFloatMenu();
        buildTrayMenuSoon();
        return followFloat();
    }
    if (action === 'off') {
        floatSet({ float: false });
        if (Notification.isSupported()) {
            new Notification({ silent: true, title: 'Fyx', body: 'The floating button is off. Turn it back on from the tray icon or in Settings.' }).show();
        }
        return undefined;
    }
    if (['allow', 'allow-rest', 'deny', 'stop', 'continue', 'preview', 'open'].includes(action)) {
        const out = await agentAct(action, now.key);
        if (action === 'open' || action === 'preview') {
            closeFloatMenu();
        }
        return out;
    }
    return undefined;
}

// ---- Liquid glass: the wallpaper behind Fyx, blurred in the page ----
let wallCache;

/** The picture on the desktop, and the file it came from. */
async function wallpaperPicture() {
    if (process.platform !== 'win32') {
        return {};
    }
    const reg = await run('reg', ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper']);
    const file = /WallPaper\s+REG_SZ\s+(.+)/i.exec(reg)?.[1]?.trim();
    const candidates = [file, path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper')].filter(Boolean);
    for (const candidate of candidates) {
        try {
            const img = nativeImage.createFromBuffer(fs.readFileSync(candidate));
            if (!img.isEmpty()) {
                return { image: img, file: candidate };
            }
        } catch {
            // The next place a wallpaper may be.
        }
    }
    return {};
}

let wallPalette;
let wallSeen = '';

/** Colours for the Wallpaper design. Read again only when the picture changes, which also covers a slideshow. */
async function wallColors() {
    const { image, file } = await wallpaperPicture();
    if (!image) {
        return wallPalette;
    }
    const stamp = `${file}:${fs.statSync(file).mtimeMs}`;
    if (stamp !== wallSeen) {
        wallSeen = stamp;
        wallPalette = paletteFromPixels(image.resize({ width: 64, height: 36, quality: 'good' }).toBitmap());
    }
    return wallPalette;
}

/** The wallpaper changed while Fyx is open: its colours follow, on everything. */
function watchWallpaper() {
    setInterval(async () => {
        if (widgetLook() !== 'wallpaper') {
            return;
        }
        const before = wallSeen;
        await wallColors().catch(() => undefined);
        if (wallSeen !== before) {
            refreshSoon();
            sendFloat();
        }
    }, 60 * 1000);
}

/** The desktop wallpaper, sized to the screen, and whether it is light (so the text over it stays readable). */
async function wallpaper() {
    if (wallCache) {
        return wallCache;
    }
    const display = screen.getPrimaryDisplay();
    const { image } = await wallpaperPicture();
    if (!image) {
        return undefined;
    }
    const { width, height } = display.size;
    // Cover the screen the way Windows fills it, at a size that stays light to send.
    const src = image.getSize();
    const scale = Math.max(width / src.width, height / src.height);
    const cover = image.resize({ width: Math.round(src.width * scale), height: Math.round(src.height * scale), quality: 'good' });
    const c = cover.getSize();
    const cropped = cover.crop({ x: Math.max(0, Math.round((c.width - width) / 2)), y: Math.max(0, Math.round((c.height - height) / 2)), width: Math.min(width, c.width), height: Math.min(height, c.height) });
    const tiny = cropped.resize({ width: 16, height: 9 }).toBitmap();
    let sum = 0;
    for (let i = 0; i < tiny.length; i += 4) {
        sum += 0.0722 * tiny[i] + 0.7152 * tiny[i + 1] + 0.2126 * tiny[i + 2];
    }
    const small = cropped.resize({ width: Math.min(1280, width) });
    wallCache = { url: `data:image/jpeg;base64,${small.toJPEG(76).toString('base64')}`, light: sum / (tiny.length / 4) > 150, width, height };
    return wallCache;
}

/** Where a window sits on its screen, so its page can line the wallpaper up behind it. */
function tellGeometry(w) {
    if (!w || w.isDestroyed()) {
        return;
    }
    const b = w.getBounds();
    const d = screen.getDisplayMatching(b).bounds;
    w.webContents.send('fyx:geometry', { x: b.x - d.x, y: b.y - d.y });
}

// ---- Speaking: sentence by sentence, so the first words come in about two seconds ----
let speechId = 0;
let voiceProgress = -1;

function sentences(text) {
    return String(text).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) || [];
}

/** Whether Fyx has a voice: the one on the laptop, or the online one the person chose, with its key. */
function canSpeak(s = settings()) {
    return voice.downloaded() || (s.speaker === 'groq' && groqKeys().length > 0) || (s.speaker === 'gemini' && geminiKeys().length > 0);
}

/** The person's name said their way, for the voice on the laptop. */
function lexicon(s = settings()) {
    return s.nameFor && s.nameIpa ? [{ word: s.nameFor, ipa: s.nameIpa }] : [];
}

// An online voice out of free requests rests for ten minutes; a key it refused is not tried again until Fyx restarts.
const resting = { groq: 0, gemini: 0 };
const refusedKeys = new Set();
/** What the online voice last said when it could not speak, for Settings. */
let voiceProblem = '';

/**
 * One piece of what Fyx says, as sound: the chosen online voice when it can, otherwise the voice on the laptop.
 * @returns {Promise<{ wav: Buffer, by: string, why?: string }>}
 */
async function soundOf(text, s, online) {
    let why;
    if (online && Date.now() < resting[online]) {
        why = 'resting';
    } else if (online) {
        const keys = (online === 'groq' ? groqKeys() : geminiKeys()).filter((k) => !refusedKeys.has(k));
        why = keys.length ? 'failed' : 'no-key';
        for (const key of keys) {
            try {
                return { wav: online === 'groq' ? await cloud.orpheus(key, text, s.groqVoice) : await cloud.gemini(key, text, s.geminiVoice), by: online };
            } catch (error) {
                voiceProblem = error.message;
                if (error.kind === 'limit') {
                    resting[online] = Date.now() + 10 * 60 * 1000;
                    why = 'resting';
                    break;
                }
                if (error.kind === 'terms') {
                    why = 'terms';
                }
                if (error.kind !== 'refused' && error.kind !== 'terms') {
                    break;
                }
                refusedKeys.add(key);
            }
        }
    }
    if (!voice.downloaded()) {
        throw new Error(why || 'no-voice');
    }
    return { wav: await voice.speak(text, s.voice, lexicon(s)), by: 'kokoro', why };
}

const NAME_PROMPT = [
    "You help a speech voice say a person's first name the way that person says it.",
    'Reply only with JSON {"say": "..."}: the name respelled for an English reader, syllables split by hyphens, the stressed syllable in CAPITALS, made of plain English sounds such as uh, ee, ah, oo, ay, oh, eye.',
    'Examples: Siobhan -> shih-VAWN. Joaquin -> wah-KEEN. Ananya -> uh-NUN-yuh. Rahul -> RAH-hool.',
    'If the usual English reading is already right, reply {"say": ""}.',
].join(' ');

/** Remembers how the name sounds: the respelling (shown in Settings) and its phonemes (what the voice reads). */
async function saveNameSays(name, says) {
    const clean = say.cleanRespelling(says);
    saveSettings({ nameFor: name, nameSays: clean, nameIpa: clean ? await say.sounds(clean) : '' });
    return clean;
}

let learning;

/**
 * How the person's first name sounds, asked once of the model with their key: "Siobhan" comes back as "shih-VAWN",
 * and the voice on the laptop says it that way instead of PRAT-eek. They can change it in Settings.
 */
function learnName(name, again = false) {
    const s = settings();
    if (!name || (!again && s.nameFor === name)) {
        return Promise.resolve(s.nameFor === name ? s.nameSays || '' : '');
    }
    const tries = [
        ...groqKeys().map((key) => ({ url: 'https://api.groq.com/openai/v1/chat/completions', key, model: 'openai/gpt-oss-120b', extra: { reasoning_effort: 'low', max_completion_tokens: 300 } })),
        ...geminiKeys().map((key) => ({ url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key, model: 'gemini-2.5-flash', extra: { max_tokens: 300 } })),
    ];
    learning ??= (async () => {
        for (const t of tries) {
            try {
                const res = await fetch(t.url, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${t.key}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ model: t.model, messages: [{ role: 'system', content: NAME_PROMPT }, { role: 'user', content: name }], temperature: 0, response_format: { type: 'json_object' }, ...t.extra }),
                    signal: AbortSignal.timeout(15000),
                });
                if (res.ok) {
                    const said = JSON.parse((await res.json()).choices?.[0]?.message?.content || '{}').say;
                    if (typeof said === 'string') {
                        return saveNameSays(name, said);
                    }
                }
            } catch {
                // The next key or model.
            }
        }
        return '';
    })().finally(() => {
        learning = undefined;
    });
    return learning;
}

/** The one name Fyx starts under at sign-in. Earlier builds used two others, which are cleared, so "off" means off. */
const LOGIN_NAME = 'Fyx';
const OLD_LOGIN_NAMES = ['com.codeloft.fyx', process.execPath];

function setLogin(on) {
    if (TEST_HOME) {
        return;
    }
    // Run as "electron <app folder> --login" while not packaged, and as the app itself once it is.
    const options = app.isPackaged ? { openAtLogin: on, args: ['--login'] } : { openAtLogin: on, path: process.execPath, args: [path.resolve(__dirname), '--login'] };
    for (const name of OLD_LOGIN_NAMES) {
        app.setLoginItemSettings({ ...options, openAtLogin: false, name });
    }
    app.setLoginItemSettings({ ...options, name: LOGIN_NAME });
}

let buildTrayMenuSoon = () => {};

/**
 * The tray's way to put the floating button away and bring it back (0.8.42): hide now (until shown again or Fyx starts
 * again), for 2 hours (a time kept on disk, so a restart keeps it and it comes back by itself), or until turned back on
 * (kept on disk). Showing it again clears all three. Kept apart from capture protection, which never hides it.
 */
function floatTrayItems() {
    const away = floatHidden(settings(), Date.now(), floatHiddenNow);
    if (away) {
        const back = away.how === 'until' ? ` (back by itself at ${new Date(away.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})` : '';
        return [{ label: `Show the floating button now${back}`, click: () => floatSet({ float: true }) }];
    }
    return [{
        label: 'Hide the floating button',
        submenu: [
            { label: 'Hide now', click: () => void floatAct('hidenow') },
            { label: 'Hide for 2 hours', click: () => void floatAct('hide2h') },
            { label: 'Hide until I turn it back on', click: () => void floatAct('off') },
        ],
    }];
}

function buildTray() {
    // A Mac's menu bar is smaller than Windows' tray.
    tray = new Tray(IS_MAC ? markIcon().resize({ width: 18, height: 18 }) : markIcon());
    tray.setToolTip(barKeys() ? `Fyx · ${barKeys()}` : 'Fyx');
    const menu = () =>
        Menu.buildFromTemplate([
            { label: "Today's card", click: () => show('today') },
            { label: 'Show it to FreeAgentCoder', accelerator: showKeys() || undefined, click: () => void startCapture() },
            { label: 'Tell Fyx something', accelerator: barKeys() || undefined, click: () => openBox() },
            { type: 'separator' },
            { label: 'Show when I open the laptop', type: 'checkbox', checked: settings().showOnOpen, click: (item) => saveSettings({ showOnOpen: item.checked }) },
            {
                label: 'Desktop widget',
                submenu: [
                    { label: 'Show the widget', type: 'checkbox', checked: settings().widget, click: (item) => (item.checked ? widgetAction('back') : widgetAction('close')) },
                    ...(settings().widget && settings().widgetHiddenUntil > Date.now() ? [{ label: 'Show it now (it was hidden for an hour)', click: () => widgetAction('back') }] : []),
                    { type: 'separator' },
                    ...[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']].map(([v, label]) => ({ label, type: 'radio', checked: settings().widgetSize === v, click: () => (widgetAction('back'), widgetAction('size', v)) })),
                    { type: 'separator' },
                    { label: 'Lock its position', type: 'checkbox', checked: !!settings().widgetLocked, click: () => widgetAction('lock') },
                    { label: 'Find a free spot', enabled: settings().widget, click: () => widgetAction('freespot') },
                    { type: 'separator' },
                    { label: 'Hide for 1 hour', enabled: settings().widget, click: () => widgetAction('hour') },
                ],
            },
            { label: 'Floating button', type: 'checkbox', checked: settings().float, click: (item) => floatSet({ float: item.checked }) },
            ...floatTrayItems(),
            { label: 'Run the setup again', click: () => show('setup') },
            { label: 'Start with my computer', type: 'checkbox', checked: settings().startAtLogin, click: (item) => (saveSettings({ startAtLogin: item.checked }), setLogin(item.checked)) },
            ...(process.platform === 'win32' ? [{ label: 'Listen for "Hey Fyx"', type: 'checkbox', checked: settings().wakeWord, click: (item) => (saveSettings({ wakeWord: item.checked }), item.checked ? startWake() : stopWake()) }] : []),
            { type: 'separator' },
            { label: 'Quit Fyx', click: () => app.quit() },
        ]);
    tray.setContextMenu(menu());
    buildTrayMenuSoon = () => {
        tray.setToolTip(barKeys() ? `Fyx · ${barKeys()}` : 'Fyx');
        tray.setContextMenu(menu());
    };
    tray.on('click', () => (win.isVisible() ? hide() : show('today')));
    tray.on('right-click', () => tray.setContextMenu(menu()));
}

function wireIpc() {
    ipcMain.handle('fyx:today', () => today());
    // The widget goes away only by its own buttons (minimise, an hour, close), never as a side effect.
    ipcMain.on('fyx:hide', (e) => !(widget && e.sender === widget.webContents) && hide());
    // A mail being written: clicks outside no longer close the box; back to the list, they do again.
    ipcMain.on('fyx:holdOpen', (_e, on) => {
        if (on) {
            clearInterval(boxOutside);
        } else if (win?.isVisible() && POPUP_MODES.has(winMode) && !boxQuiet) {
            watchOutsideBox();
        }
    });
    // The widget's size is the person's: only the card sizes itself to what it shows.
    // Copy and cut from the passive box: text only, from the card's own page, at most 10,000 characters.
    ipcMain.on('fyx:passiveCopy', (e, text) => {
        if (win && e.sender === win.webContents && passive && typeof text === 'string') {
            clipboard.writeText(text.slice(0, 10_000));
        }
    });
    ipcMain.on('fyx:islandBox', (e, box) => {
        if (floater && e.sender === floater.webContents && box && Number.isFinite(box.w) && Number.isFinite(box.h)) {
            islandBox = { w: Math.round(box.w), h: Math.round(box.h), capH: Math.round(box.capH || 44) };
        }
    });
    ipcMain.on('fyx:resize', (e, height) => {
        if (!win || e.sender !== win.webContents) {
            return;
        }
        // A card that keeps changing its own height shakes up and down (the owner, 23 Nov): noted once a minute.
        const now = Date.now();
        resizes.push({ at: now, h: Math.ceil(height) });
        resizes = resizes.filter((r) => now - r.at < 5000);
        if (resizes.length >= 12 && now - resizeNoted > 60_000) {
            resizeNoted = now;
            log.note(`card resized ${resizes.length} times in 5 s: ${[...new Set(resizes.map((r) => r.h))].join(', ')}`);
        }
        place(Math.ceil(height));
    });
    ipcMain.on('fyx:drawn', (e) => {
        if (win && e.sender === win.webContents) {
            cardWaiting?.();
            cardWaiting = undefined;
        }
    });
    ipcMain.on('fyx:openCard', (_e, mode) => void show(['settings', 'setup', 'mail'].includes(mode) ? mode : 'today'));
    ipcMain.on('fyx:openMail', (_e, uid) => void show('mail', false, false, { mail: Number(uid) ? { view: 'opening', uid: Number(uid) } : { view: 'list' } }));
    ipcMain.handle('fyx:mail', (_e, what, value) => mailAct(String(what), value && typeof value === 'object' ? value : {}));
    ipcMain.handle('fyx:openKeysPage', () => shell.openExternal(GROQ_KEYS_PAGE));
    ipcMain.handle('fyx:setVoiceMode', (_e, mode) => (saveSettings({ voiceMode: ['auto', 'keys', 'free'].includes(mode) ? mode : 'auto' }), refreshSoon(), true));
    // The short setup: the widget and the button arrive when it gets to them, so a new person meets one thing at a time.
    ipcMain.handle('fyx:setupAct', (_e, action, value) => {
        if (action === 'talk') {
            saveSettings({ talk: value === 'yes', talkAsked: true });
            return true;
        }
        if (action === 'widget') {
            if (settings().widget) {
                createWidget();
            }
            return { found: settings().widgetFound, size: widgetLayout().size };
        }
        if (action === 'float') {
            floatSet({ float: value === 'on' });
            return true;
        }
        if (action === 'done') {
            saveSettings({ setupDone: true });
            if (settings().widget) {
                createWidget();
            }
            if (settings().float) {
                createFloat();
            }
            hide();
            return true;
        }
        return false;
    });
    ipcMain.handle('fyx:widgetAction', (_e, action, value) => widgetAction(String(action), String(value ?? '')));
    ipcMain.handle('fyx:widgetMenu', () => toggleWidgetMenu());
    ipcMain.on('fyx:pressed', (_e, what) => {
        const name = String(what).slice(0, 40);
        log.note(`pressed ${name}`);
        // What the person really uses decides which tiles come first.
        const tile = { focus: 'focus', expand: 'today', addtodo: 'today', mailtop: 'mail', openmail: 'mail' }[name];
        if (tile) {
            const use = settings().tileUse || {};
            saveSettings({ tileUse: { ...use, [tile]: (use[tile] || 0) + 1 } });
        }
    });
    ipcMain.on('fyx:widgetDrag', (_e, phase) => widgetDrag(String(phase)));
    ipcMain.on('fyx:widgetKeyboard', (_e, on) => widgetKeyboard(!!on));
    ipcMain.handle('fyx:floatAct', (_e, action) => floatAct(String(action)));
    ipcMain.handle('fyx:floatSet', (_e, patch) => floatSet(patch));
    ipcMain.on('fyx:floatDrag', (_e, phase) => floatDrag(String(phase)));
    ipcMain.on('fyx:floatHeight', (_e, height) => {
        floatMenuHeight = Math.max(120, Math.min(600, Number(height) || 214));
        if (floatUp() && floatOpen) {
            placeFloatMenu();
            sendFloat();
        }
    });
    ipcMain.handle('fyx:wallpaper', () => wallpaper());
    ipcMain.handle('fyx:voiceState', () => ({ downloaded: voice.downloaded(), progress: voiceProgress, voices: voice.VOICES, voice: settings().voice, talk: settings().talk, speaker: settings().speaker }));
    // The natural voice, downloaded once when the person asks for it.
    ipcMain.handle('fyx:getVoice', async (e) => {
        try {
            voiceProgress = 0;
            await voice.load((p) => {
                voiceProgress = p;
                if (!e.sender.isDestroyed()) {
                    e.sender.send('fyx:voiceProgress', p);
                }
            });
            voiceProgress = -1;
            return { ok: true };
        } catch (error) {
            voiceProgress = -1;
            return { ok: false, text: `The voice could not be downloaded: ${error.message}` };
        }
    });
    ipcMain.handle('fyx:saveVoice', (_e, { id, talk, speaker, groqVoice, geminiVoice }) => {
        saveSettings({
            ...(voice.VOICES.some((v) => v.id === id) ? { voice: id } : {}),
            ...(typeof talk === 'boolean' ? { talk, talkAsked: true } : {}),
            ...(['kokoro', 'groq', 'gemini'].includes(speaker) ? { speaker } : {}),
            ...(cloud.GROQ_VOICES.some((v) => v.id === groqVoice) ? { groqVoice } : {}),
            ...(cloud.GEMINI_VOICES.some((v) => v.id === geminiVoice) ? { geminiVoice } : {}),
        });
        return true;
    });
    // How the person's name sounds: typed in Settings, or asked of the model again.
    ipcMain.handle('fyx:saveName', async (_e, says) => (knownName ? { ok: true, says: await saveNameSays(knownName, says) } : { ok: false }));
    ipcMain.handle('fyx:learnName', async () => ({ says: await learnName(knownName, true) }));
    // Groq's voice needs its terms accepted once by the person, signed in to Groq: Fyx opens that page, nothing else.
    ipcMain.handle('fyx:openTerms', async () => (refusedKeys.clear(), await shell.openExternal(cloud.GROQ_TERMS), true));
    // Each sentence goes to the page as soon as it is ready; a newer request stops an older one.
    ipcMain.handle('fyx:speak', async (e, text, opts = {}) => {
        const s = settings();
        // What a mail says is only ever said by the voice on this computer: an online voice would hear it.
        const local = !!opts?.local;
        if (local ? !voice.downloaded() : !canSpeak(s)) {
            return { ok: false, reason: 'no-voice' };
        }
        const id = ++speechId;
        const online = !local && ['groq', 'gemini'].includes(s.speaker) ? s.speaker : '';
        // An online voice takes sentences together (fewer requests); the laptop's goes a sentence at a time.
        const parts = (online ? say.chunks(text, 190) : sentences(text)).slice(0, 8);
        void (async () => {
            let use = online;
            for (let i = 0; i < parts.length && id === speechId; i++) {
                try {
                    const { wav, by, why } = await soundOf(parts[i], s, use);
                    // Once it falls back it keeps the laptop's voice, so one answer never changes voice halfway.
                    use = by === 'kokoro' ? '' : use;
                    if (id === speechId && !e.sender.isDestroyed()) {
                        e.sender.send('fyx:speech', { id, wav, text: parts[i], last: i === parts.length - 1, fell: online && by === 'kokoro' && i === 0 ? why : undefined });
                    }
                } catch {
                    if (!e.sender.isDestroyed()) {
                        e.sender.send('fyx:speech', { id, last: true });
                    }
                    return;
                }
            }
        })();
        return { ok: true, id };
    });
    ipcMain.on('fyx:stopSpeech', () => {
        speechId++;
    });
    ipcMain.handle('fyx:todos', () => todos());
    ipcMain.handle('fyx:addTodo', (_e, text) => {
        const list = todos();
        const { text: words, dueAt: due } = todoWhen(String(text).slice(0, 300));
        const item = { id: crypto.randomUUID(), text: words, done: false, at: Date.now(), ...(due ? { dueAt: due } : {}) };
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
        noteUsage({ doIt: 1 });
        toVsCode(todo.text);
        return { ok: true };
    });
    ipcMain.handle('fyx:pinTodo', (_e, id) => (saveTodos(todos().map((t) => ({ ...t, pinned: t.id === id && !t.pinned }))), true));
    // The card's focus timer, for the island (0.8.49).
    ipcMain.on('fyx:focusState', (_e, focus) => {
        focusNow = focus && typeof focus.endsAt === 'number' ? { endsAt: focus.endsAt, total: Number(focus.total) || 0, paused: !!focus.paused, left: Number(focus.left) || 0, task: String(focus.task || 'Focus').slice(0, 80) } : null;
        sendFloat();
    });
    ipcMain.on('fyx:notify', (_e, { title, body }) => {
        if (Notification.isSupported()) {
            const note = new Notification({ silent: true, title: String(title).slice(0, 80), body: String(body).slice(0, 200) });
            note.on('click', () => void show('today'));
            note.show();
        }
    });
    ipcMain.handle('fyx:removeTodo', (_e, id) => (saveTodos(todos().filter((t) => t.id !== id)), true));
    // What the person typed or said: understood by the model when there is a key, by plain rules otherwise, then done.
    ipcMain.on('fyx:quit', () => app.quit());
    ipcMain.handle('fyx:setKey', (_e, which, accel) => setKey(String(which), String(accel)));
    // While the person presses a new shortcut, Fyx's own are let go, so the keys reach the page.
    ipcMain.handle('fyx:pauseKeys', (_e, paused) => (paused ? globalShortcut.unregisterAll() : registerKeys(), true));
    ipcMain.handle('fyx:saveLook', (_e, patch = {}) => {
        const next = {};
        if (['auto', 'sphere', 'material', 'logo', 'none'].includes(patch.face)) {
            next.face = patch.face;
        }
        if (['round', 'regular'].includes(patch.corners)) {
            next.corners = patch.corners;
        }
        if (typeof patch.noticeApp === 'boolean') {
            next.noticeApp = patch.noticeApp;
        }
        if (typeof patch.barReady === 'boolean') {
            next.barReady = patch.barReady;
        }
        if (typeof patch.boxTyping === 'boolean') {
            next.boxTyping = patch.boxTyping;
        }
        if (typeof patch.captureHide === 'boolean') {
            next.captureHide = patch.captureHide;
        }
        if (Number(patch.widgetOpacity) >= 30 && Number(patch.widgetOpacity) <= 100) {
            next.widgetOpacity = Math.round(Number(patch.widgetOpacity));
        }
        if (typeof patch.myName === 'string') {
            const name = patch.myName.replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40);
            // A new name is said again from scratch: how it sounds is asked once more.
            Object.assign(next, { myName: name || undefined, nameFor: undefined, nameSays: undefined, nameIpa: undefined });
        }
        saveSettings(next);
        if ('captureHide' in next) {
            applyCaptureProtection();
        }
        refreshSoon();
        return true;
    });
    ipcMain.handle('fyx:agentAct', (_e, { action, key, value } = {}) => agentAct(String(action), String(key || ''), value));
    ipcMain.handle('fyx:eventSay', (_e, { uid, at, answer } = {}) => (DEMO || SNAPSHOT ? { ok: true } : eventSay(Number(uid), Number(at), String(answer))));
    ipcMain.handle('fyx:job', (_e, { action, id } = {}) => (DEMO || SNAPSHOT ? { ok: true } : jobAct(String(action), String(id || ''))));
    ipcMain.handle('fyx:saveAgentMode', (_e, mode) => (saveSettings({ agentCard: ['always', 'needs', 'never'].includes(mode) ? mode : 'always', agentCloses: 0 }), true));
    ipcMain.handle('fyx:isMailQuestion', (_e, text) => plainMailQuestion(text) || !!whatsOnQuestion(text));
    // The yes or no to what it asked. A plan left waiting does not keep for long, and only ever runs once.
    ipcMain.handle('fyx:answerPlan', async (_e, id, yes) => {
        const waiting = plansWaiting.get(String(id));
        plansWaiting.clear();
        if (!yes) {
            return { reply: 'Okay, I left it.', results: [], smart: true };
        }
        if (!waiting || Date.now() - waiting.at > PLAN_KEEPS) {
            return { reply: 'That was a while ago, so I left it. Ask again if you still want it.', results: [], smart: true };
        }
        const done = await execute(waiting.plan, waiting.target, waiting.line);
        const reply = doneLine(done.results);
        noteTurn('yes', reply);
        return { reply, results: done.results, refresh: done.refresh, smart: true, close: done.results.length > 0 && done.results.every((r) => r.ok && r.external) };
    });
    ipcMain.handle('fyx:saveWidgets', (_e, ids) => {
        saveSettings({ widgets: (Array.isArray(ids) ? ids : []).map(String).filter((id, i, all) => /^[a-z]{1,16}$/.test(id) && all.indexOf(id) === i).slice(0, 12) });
        refreshSoon();
        return true;
    });
    // What the person keeps going to comes sooner in the stack. Only widget names are counted.
    ipcMain.on('fyx:noteCard', (_e, id) => {
        const use = settings().cardUse || {};
        if (/^[a-z]{1,16}$/.test(String(id))) {
            saveSettings({ cardUse: { ...use, [id]: (use[id] || 0) + 1 } });
        }
    });
    // The rest of today's list moves on to tomorrow morning, each keeping its place.
    ipcMain.handle('fyx:moveToTomorrow', () => {
        const morning = new Date();
        morning.setDate(morning.getDate() + 1);
        morning.setHours(9, 0, 0, 0);
        saveTodos(todos().map((t) => (t.done || (t.dueAt && t.dueAt > morning.getTime()) ? t : { ...t, dueAt: morning.getTime(), reminded: false })));
        saveSettings({ hintDone: { ...(settings().hintDone || {}), evening: new Date().toDateString() } });
        refreshSoon();
        return true;
    });
    ipcMain.handle('fyx:skipHint', (_e, id) => {
        // The morning and evening notes are once a day; anything else rests a while.
        if (id === 'morning' || id === 'evening') {
            saveSettings({ hintDone: { ...(settings().hintDone || {}), [id]: new Date().toDateString() } });
        }
        hintsSkipped.set(String(id), Date.now() + HINT_REST);
        refreshSoon();
        return true;
    });
    ipcMain.on('fyx:editWidgets', () => {
        hide();
        widget?.webContents.send('fyx:editWidgets');
    });
    ipcMain.handle('fyx:update', (_e, what) => {
        if (what === 'check') {
            return updater.check();
        }
        if (what === 'install') {
            return updater.install();
        }
        if (what === 'restart') {
            return updater.restart();
        }
        if (what === 'auto-on' || what === 'auto-off') {
            saveSettings({ updateAuto: what === 'auto-on' });
        }
        return updater.now();
    });
    // Ask on the widget: the same box.
    ipcMain.on('fyx:askOpen', (_e, how) => {
        void openBox({ newTask: !!how?.agent, addTodo: !!how?.todo, say: how?.say ? String(how.say).slice(0, 200) : undefined });
    });
    ipcMain.on('fyx:cardKeyboard', () => {
        // Never while the bar takes typing passively: its clicks never ask for the keyboard (ui/app.js).
        if (passive) {
            return;
        }
        endQuietBox();
        setBarActivates(true);
        win.focus();
    });
    ipcMain.on('fyx:pillBox', (_e, box) => {
        pillBox = { width: Number(box?.width) || 0, height: Number(box?.height) || 0 };
    });
    // Pressing the pill opens what it was showing, as a card over the app in use: the widget itself stays where it is.
    ipcMain.on('fyx:pillAct', (_e, item) => {
        if (item?.kind === 'mail' && Number(item.uid)) {
            void show('mail', false, false, { noFocus: true, mail: { view: 'opening', uid: Number(item.uid) } });
        } else if (item?.kind === 'today') {
            void show('today', false, false, { noFocus: true });
        } else if (item?.kind === 'agent') {
            void agentAct('open', currentTask(readLive(FILES.live)).key);
        } else {
            void openBox();
        }
    });
    ipcMain.on('fyx:widgetFit', (_e, wish) => {
        fitWish = { tight: !!wish?.tight, things: Number(wish?.things) || 0 };
    });
    ipcMain.handle('fyx:chatSaved', () => savedChat());
    ipcMain.handle('fyx:chatClear', () => (clearChat(), true));
    ipcMain.handle('fyx:ask', async (_e, text, opts = {}) => {
        const line = String(text || '').trim().slice(0, 1000);
        if (!line) {
            return { reply: '', results: [] };
        }
        noteUsage({ asks: 1, ...(opts.spoken ? { voice: 1 } : {}) });
        if (/^(quit|exit|close|stop)( the)? fyx[.!]?$/i.test(line)) {
            setTimeout(() => app.quit(), 600);
            return { reply: 'Closing Fyx. The notification turns it back on, and it starts with your computer too.', results: [] };
        }
        // After the main point of a mail, "read more" means that mail, and no model is asked what it means.
        if (READ_MORE.test(line) && briefOf.uid && Date.now() - briefOf.at < 10 * 60 * 1000) {
            void show('mail', false, false, { mail: { view: 'opening', uid: briefOf.uid } });
            return { reply: '', results: [], smart: true };
        }
        const ctx = context(opts);
        // How far the coding task is: answered from its live status, here, with no model (28 Nov: "which task?").
        if (asksAboutTask(line)) {
            const reply = taskAnswer(currentTask(readLive(FILES.live)).status);
            noteTurn(line, reply);
            return { reply, results: [], smart: true };
        }
        if (FORGET_CHAT.test(line)) {
            clearChat();
            return { reply: 'Fresh start. What’s next?', results: [], smart: true };
        }
        if (SEES_SCREEN.test(line)) {
            // startCapture hides the box and opens the picker; after the region is drawn it goes to FreeAgentCoder in VS Code.
            void startCapture();
            noteTurn(line, 'Opened the screen picker so you could show me part of your screen.');
            return { reply: '', results: [], smart: true };
        }
        const on = whatsOnQuestion(line);
        if (on) {
            const out = await answerWhatsOn(on);
            // Never what it said: this is what the model is told next time.
            noteTurn(line, 'Answered from your mail and to-dos, on this computer.');
            return { reply: out.say, mail: out.mail ? { ...out.mail, say: out.say } : undefined, results: [], smart: true };
        }
        // Worked out here, because a model never sees what a mail says.
        const meant = mailMeant(line, mailCards());
        if (meant) {
            const s = settings();
            saveSettings({ mailDone: [...(s.mailDone || []), meant.uid].slice(-200), mailNotMine: [...(s.mailNotMine || []), subjectMark(meant.subject)].slice(-100) });
            const reply = kindWords(line);
            noteTurn(line, reply);
            refreshSoon();
            return { reply, results: [], refresh: true, smart: true, undoMail: meant.uid };
        }
        const quick = plainMailQuestion(line) ? undefined : quickPlan(line, ctx, (name) => !!appNamed(name));
        const asked = !quick && !plainMailQuestion(line);
        const smart = quick || (asked ? await smartPlan(line, ctx, !!opts.spoken) : undefined);
        // Models were asked and none answered in time: said plainly, not guessed at. A question never becomes a to-do.
        if (asked && !smart && Date.now() - askSpentAt < 60 * 1000) {
            return { reply: 'You have used today’s free answers, and they’re back tomorrow. Opening apps, to-dos and your mail still work, and your own free Groq key has no limit.', results: [], smart: true };
        }
        if (asked && !smart && voiceRoute() !== 'none') {
            return { reply: 'The free models are slow right now, so I could not work that out. Try again in a moment.', results: [], retry: line, smart: true };
        }
        const planned = smart || offlinePlan(line, ctx);
        const plan = ctx.target === 'vscode' ? planned : withoutStrayCoding(planned, line);
        // Anything else said since, and "open it" no longer means that mail.
        briefOf = { uid: 0, at: 0 };
        if (needsYes(plan, { spoken: !!opts.spoken })) {
            const id = crypto.randomUUID();
            const question = askLine(plan.actions);
            plansWaiting.clear();
            plansWaiting.set(id, { plan, target: ctx.target, line, at: Date.now() });
            noteTurn(line, question);
            return { reply: question, confirm: id, results: [], smart: true };
        }
        const done = await execute(plan, ctx.target, line);
        // Never done.mail: this is what the model is told next time.
        // Nothing it tried worked: say what happened, never the model's cheerful line about it (29 Nov: "I'll set a timer").
        const failed = done.results.filter((r) => !r.ok);
        const said = failed.length && failed.length === done.results.length ? `${failed.map((r) => r.text.replace(/[.!]$/, '')).join('. ')}.` : plan.reply;
        noteTurn(line, said || done.results.map((r) => r.text).join('; '));
        return { reply: done.mail?.say ?? said, mail: done.mail, results: done.results, refresh: done.refresh, close: done.results.length > 0 && done.results.every((r) => r.ok && r.external), smart: !!smart || !!done.mail };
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
    // The widget follows the card's look when the person chose that.
    // Asks FreeAgentCoder in VS Code for the person's keys; VS Code asks them before sharing anything.
    ipcMain.handle('fyx:shareKeys', async () => {
        if (!connected()) {
            return { ok: false, text: RECONNECT };
        }
        const lives = readLive(FILES.live);
        const target = lastWindow(lives);
        sendCommand(FILES.inbox, linkSecret(), { window: target ? target.window : 'any', action: 'share-keys' });
        // VS Code asks the person, so it comes to the front.
        focusVsCode(target);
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
        return toVsCode(String(text), folder ? String(folder) : undefined) ? { ok: true } : { ok: false, text: RECONNECT };
    });
    ipcMain.handle('fyx:openFolder', async (_e, folder) => (await openFolder(String(folder)), true));
    ipcMain.handle('fyx:settings', () => ({ ...widgetLayout(), isMac: IS_MAC, noticeApp: settings().noticeApp !== false, boxTyping: settings().boxTyping === true, barReady: settings().barReady !== false, update: updater.now(), updateAuto: settings().updateAuto !== false, voiceFree: { left: freeVoiceLeft(), limit: FREE_VOICE }, voiceMode: settings().voiceMode || 'auto', keysThere: readJson(FILES.today, undefined)?.keys, widget: settings().widget, widgetSize: settings().widgetSize, widgetLook: widgetLook(), accent: settings().accent || 'auto', float: settings().float, floatAway: settings().floatHiddenUntil > Date.now(), floatStyle: settings().floatStyle, floatSize: settings().floatSize, floatColor: settings().floatColor, floatOpacity: settings().floatOpacity, floatTuck: settings().floatTuck, islandFace: ['dot', 'square', 'orb', 'name', 'soft', 'robot'].includes(settings().islandFace) ? settings().islandFace : 'dot', mailUser: mailAccount() ? settings().mail.user : '', widgetAway: settings().widgetHiddenUntil > Date.now(), talk: settings().talk, voiceName: settings().voice, voiceReady: voice.downloaded(), voiceProgress, voices: voice.VOICES, speaker: settings().speaker, groqVoice: settings().groqVoice, geminiVoice: settings().geminiVoice, groqVoices: cloud.GROQ_VOICES, geminiVoices: cloud.GEMINI_VOICES, online: { groq: groqKeys().length > 0, gemini: geminiKeys().length > 0 }, voiceProblem, groqTerms: /terms acceptance/i.test(voiceProblem), agentCard: settings().agentCard || 'always', face: settings().face || 'auto', widgetOpacity: settings().widgetOpacity ?? 100, myName: settings().myName || '', shortcuts: { bar: keyText(settings().keys?.bar || SHORTCUT), show: keyText(settings().keys?.show || SHOW_SHORTCUT) }, name: knownName, nameSays: settings().nameFor === knownName ? settings().nameSays || '' : '', ...(SNAPSHOT ? { widget: true } : {}), showOnOpen: settings().showOnOpen, startAtLogin: settings().startAtLogin, wakeWord: settings().wakeWord, wakeThreshold: settings().wakeThreshold, wakeState, windows: process.platform === 'win32', voice: groqKeys().length > 0, keys: keySource(), target: settings().target, theme: SNAP_THEME || settings().theme, version: VERSION, canEncrypt: canEncrypt(), captureHide: settings().captureHide !== false, capture: captureNow() }));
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
        const before = settings();
        const next = saveSettings({ showOnOpen: !!patch.showOnOpen, startAtLogin: !!patch.startAtLogin, wakeWord: !!patch.wakeWord, ...(typeof patch.widget === 'boolean' ? { widget: patch.widget } : {}), ...(typeof patch.talk === 'boolean' ? { talk: patch.talk } : {}) });
        if (next.widget) {
            // Switched on again: back from any hour away, at full size.
            if (!before.widget) {
                saveSettings({ widgetHiddenUntil: 0, widgetMin: false });
            }
            createWidget();
        } else {
            noteUsage();
            destroyWidget();
        }
        setLogin(next.startAtLogin);
        if (next.wakeWord) {
            startWake();
        } else {
            stopWake();
        }
        return true;
    });
    // Silence comes back as the names it was given as hints. That is nobody asking for anything.
    ipcMain.handle('fyx:transcribe', async (_e, bytes) => {
        const out = await transcribe(bytes);
        return out.text && heardNothing(out.text, speechHints()) ? { text: '', nothing: true } : out;
    });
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
        noteUsage({ showIt: 1 });
        saveTodos([...todos(), { id: crypto.randomUUID(), text: `${ask} (from your screen)`, prompt, done: false, at: Date.now(), agent: 'working', sentAt: Date.now() }]);
        await toVsCode(prompt, project?.folder, String(id));
        return { ok: true, text: `Sent with the picture to FreeAgentCoder${project ? ` in ${project.name}` : ''}` };
    });
    ipcMain.on('fyx:painted', async (e) => {
        // Only the card's own page ends a snapshot (a widget opened by the self-test paints too).
        if (!SNAPSHOT || e.sender !== win.webContents) {
            return;
        }
        // --wait <ms>: let animations settle first (a stack raising its new top takes a moment).
        await new Promise((r) => setTimeout(r, args.includes('--wait') ? Number(args[args.indexOf('--wait') + 1]) || 900 : 900));
        const image = await win.webContents.capturePage();
        fs.writeFileSync(SNAPSHOT, image.toPNG());
        app.quit();
    });
}

/**
 * Only with --real-mouse in the self-test: a real pointer on the real floating button, opening its menu and pressing Ask.
 * A window of its own lies under everything clicked, and nothing is clicked unless that window or the button is really
 * what is at that point, so a click can never reach the person's apps. The pointer goes back where it was.
 */
async function realTap() {
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    koffi.struct('TAP_POINT', { x: 'long', y: 'long' });
    const at = lib.func('intptr_t __stdcall WindowFromPoint(TAP_POINT p)');
    const root = lib.func('intptr_t __stdcall GetAncestor(intptr_t hwnd, uint32_t flags)');
    const getPos = lib.func('bool __stdcall GetCursorPos(_Out_ TAP_POINT *p)');
    const setPos = lib.func('bool __stdcall SetCursorPos(int x, int y)');
    const mouse = lib.func('void __stdcall mouse_event(uint32_t flags, uint32_t dx, uint32_t dy, uint32_t data, uintptr_t extra)');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    clearInterval(floatTimer);
    closeFloatMenu();
    // Clear of a Fyx the person may have running, whose button sits at 0.4 unless they moved it.
    saveSettings({ floatPos: { edge: 'right', y: 0.72 } });
    const home = floatHome();
    floater.setBounds(home);
    floater.showInactive();
    const blocker = new BrowserWindow({ x: home.x - 340, y: home.y - 30, width: 340 + home.width, height: 360, frame: false, skipTaskbar: true, alwaysOnTop: true, show: false, focusable: false, backgroundColor: '#223344' });
    blocker.setAlwaysOnTop(true, 'floating');
    await blocker.loadURL('data:text/html,<body style="margin:0;background:#223344"></body>');
    blocker.showInactive();
    floater.moveTop();
    await wait(400);
    const was = {};
    getPos(was);
    const report = {};
    const ours = (point) => {
        const r = root(at(point), 2);
        return r === desk.handleOf(floater) ? 'button' : r === desk.handleOf(blocker) ? 'blocker' : 'other';
    };
    const screenPoint = (dip) => {
        const p = screen.dipToScreenPoint(dip);
        return { x: Math.round(p.x), y: Math.round(p.y) };
    };
    const click = () => {
        mouse(0x2, 0, 0, 0, 0);
        mouse(0x4, 0, 0, 0, 0);
    };
    try {
        const middle = screenPoint({ x: home.x + home.width / 2, y: home.y + home.height / 2 });
        report.beforeHover = ours(middle);
        if (report.beforeHover === 'other') {
            return { ...report, skipped: 'something else is over that spot' };
        }
        // Moved there in small steps, as a hand would: the button wakes for the pointer.
        for (let i = 6; i >= 0; i--) {
            setPos(middle.x - i * 3, middle.y);
            await wait(30);
        }
        await wait(250);
        report.state = { bounds: floater.getBounds(), cursor: screen.getCursorScreenPoint(), wanted: middle, visible: floater.isVisible(), open: floatOpen, dragging: floatDragging, over: floatOver };
        report.hovered = await floater.webContents.executeJavaScript("document.body.classList.contains('over')");
        report.atButton = ours(middle);
        if (report.atButton !== 'button' && report.atButton !== 'blocker') {
            return { ...report, skipped: 'not ours' };
        }
        click();
        await wait(450);
        report.menuOpen = floatOpen;
        report.menuBounds = floater.getBounds();
        report.windowForeground = desk.foreground()?.hwnd === desk.handleOf(floater);
        if (floatOpen) {
            const tile = await floater.webContents.executeJavaScript(`(() => { const r = document.querySelector('[data-do="ask"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
            const b = floater.getBounds();
            const askAt = screenPoint({ x: b.x + tile.x, y: b.y + tile.y });
            setPos(askAt.x, askAt.y);
            await wait(250);
            report.atAsk = ours(askAt);
            if (report.atAsk === 'button') {
                click();
                await wait(900);
                report.afterAsk = { menuOpen: floatOpen, card: win.isVisible(), mode: winMode, shown: await win.webContents.executeJavaScript("!!document.querySelector('#ask')") };
                hide();
            }
        }
    } finally {
        setPos(was.x, was.y);
        blocker.destroy();
    }
    return report;
}

/** The agent as a snapshot draws it (the widget's and the button's demos). */
function demoNow() {
    const now = Date.now();
    const task = (over = {}) => ({ v: 1, window: 'demo', at: now, focused: false, focusedAt: now - 120_000, state: 'working', task: 'Build the navbar and routing for the landing page', project: 'packlight', startedAt: now - 200_000, steps: 6, doing: 'Editing src/components/Navbar.tsx', estimate: { low: 3, high: 7 }, ...over });
    const status = {
        ok: () => task({ state: 'waiting', approval: { id: 'a1', label: 'Run npm install react-router-dom', dangerous: false }, doing: undefined }),
        done: () => task({ state: 'done', endedAt: now - 40_000, steps: 14, files: 5, preview: 'http://localhost:5173/', doing: undefined, estimate: undefined }),
        failed: () => task({ state: 'failed', endedAt: now - 40_000, doing: undefined, estimate: undefined }),
        idle: () => null,
        first: () => null,
        recent: () => null,
    }[SNAP_MODE.split('-')[1]];
    const s = status ? status() : task();
    const kind = SNAP_MODE.split('-')[1];
    const recent = kind === 'recent' ? [{ task: 'Add a pricing page with three plans', state: 'done', reply: 'Added the pricing page with three plans and a monthly or yearly switch. The tests pass and it runs at localhost:5173.', files: 4, preview: 'http://localhost:5173/', at: now - 120_000, project: 'packlight' }] : [];
    return { connected: kind !== 'first', status: s, key: s ? 'demo:1' : '', project: kind === 'first' ? undefined : 'packlight', folder: '', recent };
}

/** A morning's jobs for snapshots: an exam got ready, a deadline put on the list, a reply written. */
function demoJobs(now) {
    const at = (h, m = 0, days = 0) => new Date(new Date(now).setHours(h, m, 0, 0) + days * 86_400_000).getTime();
    return [
        { id: 'reply:3:0', kind: 'reply', uid: 3, title: 'Reply to Asha Rao', state: 'ready', made: now - 3_600_000, draft: { to: 'asha@example.com', subject: 'Re: Project review', body: 'Hi Asha,' } },
        { id: 'prep:1:1', kind: 'prep', uid: 1, title: 'Exam: HCL Tech online test', at: at(8, 45, 1), state: 'done', made: now - 7_200_000, pack: { when: 'tomorrow at 8:45 AM', links: ['https://assess.example.com/start'], hasLogin: true, from: 'CGC Visakhapatnam' } },
        { id: 'date:2:2', kind: 'date', uid: 2, title: 'Deadline: PayPal AI Hackathon application', at: at(23, 59, 5), allDay: true, state: 'done', made: now - 7_200_000, todoId: 'd9' },
    ];
}

function agentDemo(view, over = {}) {
    const status = { v: 1, window: 'demo', at: Date.now(), focused: false, focusedAt: Date.now() - 120_000, state: 'working', task: 'Add a dark mode toggle to the settings page', project: 'brightsmile-dental', startedAt: Date.now() - 134_000, estimate: { low: 3, high: 5 }, steps: 6, doing: 'Editing src/pages/Settings.tsx', ...over };
    return { status, view, key: 'demo:1', todos: [{ id: 'd2', text: 'Record the 15-second Fyx demo' }, { id: 'd5', text: 'Reply to the Marketplace reviews' }] };
}

// A snapshot, a voice test or a brain test runs beside the real app without waking it.
if (args.includes('--icon')) {
    app.whenReady().then(() => {
        fs.writeFileSync(args[args.indexOf('--icon') + 1], markIcon().resize({ width: 128, height: 128, quality: 'best' }).toPNG());
        app.quit();
    });
} else if (SAY_TEST) {
    app.whenReady().then(async () => {
        const out = args[args.indexOf('--say-test') + 2];
        const engine = args.includes('--engine') ? args[args.indexOf('--engine') + 1] : settings().speaker;
        const picked = args.includes('--voice') ? args[args.indexOf('--voice') + 1] : '';
        const s = { ...settings(), ...(picked ? { voice: picked, groqVoice: picked, geminiVoice: picked } : {}) };
        const report = {};
        if (args.includes('--learn')) {
            await today();
            report.name = knownName;
            report.says = await learnName(knownName, true);
            Object.assign(s, settings(), picked ? { voice: picked, groqVoice: picked, geminiVoice: picked } : {});
        }
        const t = Date.now();
        try {
            const { wav, by, why } = await soundOf(SAY_TEST, s, engine === 'kokoro' ? '' : engine);
            fs.writeFileSync(out, wav);
            Object.assign(report, { by, why, problem: why ? voiceProblem : undefined, ms: Date.now() - t, bytes: wav.length });
        } catch (error) {
            report.error = error.message;
        }
        console.log('SAY', JSON.stringify(report));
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
    app.on('second-instance', (_event, argv) => {
        // Another VS Code window started the companion too: it is followed as well.
        if (COMPANION) {
            const pid = parentIn(argv);
            if (pid) {
                companionParents.add(pid);
            }
            return;
        }
        void show('today');
    });
    // Fyx closing: it says so on the laptop first, and a press on that starts it again, even with Fyx gone.
    app.on('before-quit', (e) => {
        if (quittingQuietly || !fyxRunning || TEST_HOME || DEMO || SNAPSHOT || !Notification.isSupported()) {
            return;
        }
        quittingQuietly = true;
        e.preventDefault();
        offNote = new Notification(IS_MAC ? { title: 'Fyx is off', body: 'Open Fyx from Applications to turn it back on.' } : { toastXml: OFF_TOAST });
        offNote.show();
        // Long enough for Windows to take it: it stays there after Fyx has gone.
        setTimeout(() => app.quit(), 350);
    });
    app.whenReady().then(async () => {
        if (COMPANION) {
            if (IS_MAC) {
                app.dock?.hide();
            }
            log.start(path.join(DIR, 'fyx-companion-log.txt'));
            log.note(`companion started ${VERSION}`);
            process.on('uncaughtException', (error) => log.note(`error: ${error.message}${errorAt(error)}`));
            process.on('unhandledRejection', (error) => log.note(`error: ${error?.message ?? error}${errorAt(error)}`));
            if (process.platform === 'win32') {
                app.setAppUserModelId(process.execPath);
            }
            // The secret the extension needs to take its OKs and show its progress is made here, as the full app does.
            prepare();
            createWindow();
            wireIpc();
            startCompanion();
            return;
        }
        fyxRunning = true;
        if (IS_MAC) {
            app.dock?.hide();
        }
        watchWidget();
        // What a press on the "Fyx is off" notification starts. Only an installed copy says where it lives.
        if (app.isPackaged) {
            app.setAsDefaultProtocolClient('fyx');
        }
        log.start(path.join(DIR, 'fyx-log.txt'));
        log.note(`started ${VERSION}`);
        guard = createGuard({ file: path.join(DIR, 'fyx-guard.json'), version: VERSION });
        app.on('before-quit', () => guard?.flush());
        restoreTimer();
        // A new install or update shows the island at once: a "hide for 2 hours" from before is not carried over (the
        // owner, 29 Nov: reinstalled, and the island stayed hidden by a press from the earlier install).
        if (settings().seenVersion !== VERSION) {
            saveSettings({ seenVersion: VERSION, floatHiddenUntil: 0 });
        }
        log.watchForStalls();
        // A real packaged trial points at a little server instead; what it gets must still be signed.
        startUpdater(TEST_HOME && process.env.FYX_TEST_FEED ? { feed: process.env.FYX_TEST_FEED, firstCheck: 1500 } : {});
        // A small update fetched earlier goes in now, before anything opens.
        if (settings().updateAuto !== false && updater.applyAtStart()) {
            return;
        }
        updater.watch(() => settings().updateAuto !== false);
        watchWallpaper();
        watchFront();
        remindOfMail();
        setInterval(runJobs, 10 * 60 * 1000);
        startMedia();
        // Well after the windows: this is what tells a swapped-in update that it came up.
        setTimeout(() => updater.started(), 4000);
        if (settings().mail) {
            startMailWatch();
        }
        setInterval(keepWindowsPressable, 250);
        // A crash leaves a report on this computer; nothing is ever sent.
        crashReporter.start({ uploadToServer: false });
        process.on('uncaughtException', (error) => {
            log.note(`error: ${error.message}${errorAt(error)}`);
            guard?.note('error', errorWhere(error) || 'main');
        });
        process.on('unhandledRejection', (error) => {
            log.note(`error: ${error?.message ?? error}${errorAt(error)}`);
            guard?.note('error', errorWhere(error) || 'main');
        });
        if (process.platform === 'win32') {
            // Windows shows notifications only for a known app: the installed one's id, or Electron itself while unpackaged.
            app.setAppUserModelId(app.isPackaged ? 'com.codeloft.fyx' : process.execPath);
        }
        session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'media'));
        createWindow();
        wireIpc();
        if (SNAPSHOT) {
            // A page error in a snapshot shows up here, not as a blank picture.
            win.webContents.on('console-message', (e, level, message) => {
                const kind = typeof e?.level === 'string' ? e.level : level;
                if (kind === 'error' || kind === 3) {
                    console.log('PAGE', e?.message ?? message);
                }
            });
            win.webContents.once('did-finish-load', async () => {
                if (SNAP_MODE.startsWith('float-island')) {
                    // The desktop island, open, for checking its cards and the edit panel (0.8.67). --face picks the face,
                    // --edit opens the edit panel, --bot shows the agent working so the robot wears its glasses.
                    const face = args.includes('--face') ? args[args.indexOf('--face') + 1] : 'robot';
                    const working = SNAP_MODE.includes('bot') || args.includes('--bot');
                    win.setBounds({ x: 0, y: 0, width: 760, height: 420 });
                    const media = { playing: true, title: 'Midnight City', artist: 'M83', app: 'Spotify', end: 244, position: 97, at: Date.now() };
                    const todos = [{ id: 't1', text: 'Send the invoice', due: Date.now() + 3600_000 }, { id: 't2', text: 'Call the supplier', due: 0 }];
                    const now = working ? { status: { state: 'working', task: 'Build the booking page', startedAt: Date.now() - 95_000, plan: { done: 3, total: 8 }, estimate: { high: 0.2 } } } : { status: null };
                    win.webContents.send('fyx:float', {
                        open: false, h: 'left', v: 'top', now, theme: SNAP_THEME || 'classic', accent: SNAP_ACCENT, color: 'fyx', style: 'island', size: 52, barWidth: BAR, opacity: 100,
                        done: 1, total: 3, barKeys: 'Ctrl+Alt+Space', islandFace: face, islandName: 'Fyx', hi: 'Hola, Prateek', line: 'Fyx', you: 'Prateek',
                        media: working ? null : media, todos, weather: { temp: 27, word: 'Clear', place: 'Hyderabad' }, show: islandShowView(), sound: { volume: 55, muted: false }, pinned: false,
                    });
                    setTimeout(() => win.webContents.send('fyx:floatOver', true), 60);
                    return;
                }
                if (SNAP_MODE.startsWith('float')) {
                    const open = SNAP_MODE.includes('menu');
                    const style = SNAP_MODE.includes('bar') ? 'bar' : 'icon';
                    const color = args.includes('--color') ? args[args.indexOf('--color') + 1] : 'fyx';
                    const box = buttonBox('m', style);
                    win.setBounds(open ? openBounds({ x: 900, y: 60, ...box }, 'right', 420, { x: 0, y: 0, width: 1280, height: 672 }).bounds : { x: 0, y: 0, ...box });
                    win.webContents.send('fyx:float', { open, h: 'right', v: 'top', now: demoNow(), theme: SNAP_THEME || 'classic', accent: SNAP_ACCENT, color, style, size: 52, barWidth: BAR, opacity: 100, done: 1, total: 4, barKeys: 'Ctrl+Alt+Space' });
                    return;
                }
                const layout = SNAP_MODE.startsWith('widget') ? { size: { s: 's', l: 'l', mini: 'mini', island: 'island' }[SNAP_MODE.split('-')[1]] || 'm', corner: 'top' } : undefined;
                if (layout) {
                    win.setBounds({ x: 0, y: 0, ...WIDGET_SIZES[layout.size] });
                    tellGeometry(win);
                } else {
                    place(560);
                }
                const focusDemo = { focus: { id: 'd1', endsAt: Date.now() + 18 * 60 * 1000 + 24000, total: 25 * 60 * 1000 } };
                const demos = {
                    // The Today card with a morning's jobs on it (see demoJobs).
                    'today-jobs': { mode: 'today' },
                    'today-stack': { mode: 'today' },
                    // Moments (lib/moments.js), as the pill shows them over an app.
                    'moment-before': { mode: 'agent', agent: { view: 'pill', key: 'moment:d', status: { state: 'moment', task: 'Interview in 30 min', line: 'Kratikal (SDR & ISR). I have the link ready.', moment: { actions: [{ a: 'details', label: 'Get ready', solid: true }, { a: 'join', label: 'Open the link' }] } } } },
                    'moment-ask': { mode: 'agent', agent: { view: 'pill', key: 'moment:a', status: { state: 'moment', task: 'Are you joining the session at 6:30 PM?', line: 'TMCG Upskilling Session-188: Cracking Accenture', moment: { actions: [{ a: 'in', label: "I'm in", solid: true }, { a: 'out', label: 'Not for me' }] } } } },
                    'moment-after': { mode: 'agent', agent: { view: 'pill', key: 'moment:e', status: { state: 'moment', task: 'Did you make it to the session?', line: 'TMCG Upskilling Session-188: Cracking Accenture', moment: { actions: [{ a: 'good', label: 'Yes, it went well', solid: true }, { a: 'meh', label: 'Yes, could be better' }, { a: 'skipped', label: "Didn't go" }] } } } },
                    'moment-due': { mode: 'agent', agent: { view: 'pill', key: 'moment:f', status: { state: 'moment', task: 'Due tomorrow', line: 'Deadline: PayPal AI Hackathon application', moment: { actions: [{ a: 'details', label: 'Do it now', solid: true }, { a: 'done', label: 'Already done' }, { a: 'tomorrow', label: 'Remind me tomorrow' }] } } } },
                    'moment-practice': { mode: 'agent', agent: { view: 'pill', key: 'moment:p', status: { state: 'moment', task: 'That happens, and it all counts as practice.', line: 'Want a 25-minute practice slot tomorrow evening for the Kratikal interview?', moment: { actions: [{ a: 'plan', label: 'Plan it', solid: true }, { a: 'no', label: 'No thanks' }] } } } },
                    widget: { mode: 'widget', demo: focusDemo },
                    'widget-s': { mode: 'widget' },
                    'widget-recent': { mode: 'widget' },
                    'widget-out': { mode: 'widget', demo: { answer: { limit: true } } },
                    'widget-ask': { mode: 'widget', demo: { answer: { said: 'how are you doing today', reply: 'Doing well, thanks for asking. Want me to pick up where you left off?' }, askTalk: true } },
                    'setup-0': { mode: 'setup', demo: { setup: { step: 0 } } },
                    'setup-1': { mode: 'setup', demo: { setup: { step: 1 } } },
                    'setup-2': { mode: 'setup', demo: { setup: { step: 2 } } },
                    'setup-3': { mode: 'setup', demo: { setup: { step: 3, found: { under: 0, icons: 38 }, size: 'm' } } },
                    'setup-4': { mode: 'setup', demo: { setup: { step: 4 } } },
                    'widget-ok': { mode: 'widget', demo: focusDemo },
                    'widget-done': { mode: 'widget' },
                    'widget-failed': { mode: 'widget' },
                    'widget-idle': { mode: 'widget' },
                    'widget-first': { mode: 'widget', demo: { answer: { reply: 'I am not sure what you need. Try "add a to-do" or "open Spotify".', smart: false } } },
                    'widget-l': { mode: 'widget', demo: focusDemo },
                    'widget-mini': { mode: 'widget' },
                    'widget-talk': { mode: 'widget', demo: { mood: 'speaking', caption: 'Good evening, Maya. Two things on your list today, starting with the Marketplace reviews.' } },
                    'widget-listen': { mode: 'widget', demo: { mood: 'listening', voice: { step: 'listening', heard: true } } },
                    'widget-breathe': { mode: 'widget', demo: { breathe: { start: Date.now() - 1000 } } },
                    'widget-break': { mode: 'widget', demo: { breakOffer: true, caption: 'Focus done. Nice work. Take a minute to breathe?' } },
                    'bar-today': { mode: 'bar', demo: { barToday: true } },
                    agent: { mode: 'agent', agent: agentDemo('pill') },
                    'agent-card': { mode: 'agent', agent: agentDemo('card') },
                    'agent-ok': { mode: 'agent', agent: agentDemo('card', { state: 'waiting', approval: { id: 'a1', label: 'Run npm install react-router-dom', dangerous: false } }) },
                    'agent-done': { mode: 'agent', agent: agentDemo('card', { state: 'done', endedAt: Date.now() - 40_000, steps: 14, files: 5, preview: 'http://localhost:5173/' }) },
                    'settings-end': { mode: 'settings', demo: { scrollEnd: true } },
                    alive: { mode: 'bar', demo: { mood: 'thinking', voice: { step: 'thinking', text: 'Understanding…' } } },
                    speaking: { mode: 'today', demo: { mood: 'speaking', caption: 'Good evening, Maya. You have done one thing already. Two to go, starting with the Marketplace reviews.' } },
                    answer: { mode: 'bar', demo: { answer: { said: 'remind me at 5 to call the client and open spotify', reply: "Done. I'll remind you at 5 and Spotify is opening.", results: [{ ok: true, text: 'Reminder at 5:00 PM: call the client' }, { ok: true, text: 'Opened Spotify' }], smart: true } } },
                    listening: { mode: 'bar', demo: { voice: { step: 'listening', heard: true } } },
                    focus: { mode: 'today', demo: { focus: { id: 'd1', endsAt: Date.now() + 18 * 60 * 1000 + 24000, total: 25 * 60 * 1000 } } },
                    waketest: { mode: 'waketest', demo: { wake: { step: 'listen', ready: true, level: 34, tries: [{ ok: true, confidence: 0.91, text: 'hey fix' }], since: Date.now() } } },
                    setup: { mode: 'waketest', demo: { wake: { step: 'intro', ready: true, level: 22, tries: [], since: 0 } } },
                    show: { mode: 'show', shot: { id: 'demo1234', preview: nativeImage.createFromPath(path.join(__dirname, '..', '..', 'freeagentcoder', 'media', 'gallery', 'away.png')).resize({ width: 720 }).toDataURL(), from: 'localhost:5173 - Google Chrome' } },
                    split: { mode: 'today', demo: { answer: { said: 'add a to do i have to learn unit3 from software testing and disaster', reply: 'Added two to-dos: Software Testing and Disaster Management, Unit 3.', results: [{ ok: true, text: 'Added to-do: Learn Unit 3 of Software Testing' }, { ok: true, text: 'Added to-do: Learn Unit 3 of Disaster Management' }, { ok: true, text: 'For FreeAgentCoder in packlight: add a login page', suggest: { text: 'add a login page' } }], smart: true } } },
                };
                if (SNAP_MODE === 'selftest') {
                    // The new pieces run for real once, nothing shown: the widget window, the wallpaper, a spoken sentence.
                    const report = {};
                    const wall = await wallpaper().catch((e) => ({ error: e.message }));
                    report.wallpaper = wall ? { light: wall.light, width: wall.width, height: wall.height, bytes: wall.url?.length } : 'none found';
                    // The widget's corners, its pill and its hour away, then the person's own settings put back.
                    const saved = readJson(FILES.settings, {});
                    try {
                        saveSettings({ widget: true, widgetPos: undefined, widgetSize: 'm', widgetMin: false, widgetHiddenUntil: 0 });
                        createWidget();
                        await new Promise((r) => widget.webContents.once('did-finish-load', r));
                        await new Promise((r) => setTimeout(r, 300));
                        const area = screen.getPrimaryDisplay().workArea;
                        report.area = area;
                        report.top = { ...widget.getBounds(), visible: widget.isVisible() };
                        const me = desk.handleOf(widget);
                        const stack = () => ({ widget: desk.depth(me), desktop: desk.depth(desk.desktopWindow()) });
                        report.desk = { start: stack() };
                        widgetKeyboard(true);
                        await new Promise((r) => setTimeout(r, 300));
                        report.desk.focused = { ...stack(), focused: widget.isFocused() };
                        widgetKeyboard(false);
                        const seen = desk.desktopIcons();
                        report.icons = seen ? { count: seen.icons.length, cell: seen.cell, first: seen.icons[0] } : 'unreadable';
                        const layout = iconLayout();
                        report.free = layout && place_.firstPlace(area, SIZES_LARGEST_FIRST(settings()), layout.icons, layout.cell);
                        report.cellDip = layout?.cell;
                        widgetAction('min');
                        report.mini = widget.getBounds();
                        widgetAction('restore');
                        saveSettings({ widgetLocked: true });
                        widgetAction('size', 'l');
                        report.large = widget.getBounds();
                        widgetAction('hour');
                        report.hour = { visible: widget.isVisible(), until: Math.round((settings().widgetHiddenUntil - Date.now()) / 60000) };
                        widgetAction('back');
                        report.back = widget.isVisible();
                        // The floating button for real: on the right, dragged and let go on the left, its menu, off.
                        saveSettings({ float: true, floatPos: { edge: 'right', y: 0.4 }, floatHiddenUntil: 0 });
                        createFloat();
                        await new Promise((r) => floater.webContents.once('did-finish-load', r));
                        floater.setBounds(floatHome());
                        report.float = { home: floater.getBounds(), onTop: floater.isAlwaysOnTop(), focusable: floater.isFocusable() };
                        floater.setBounds({ ...floatHome(), x: 200, y: 300 });
                        floatDragging = true;
                        settleFloat();
                        await new Promise((r) => setTimeout(r, 320));
                        report.float.settled = { bounds: floater.getBounds(), place: settings().floatPos };
                        floater.showInactive();
                        openFloatMenu();
                        await new Promise((r) => setTimeout(r, 300));
                        report.float.menu = { bounds: floater.getBounds(), focusable: floater.isFocusable(), height: floatMenuHeight };
                        closeFloatMenu();
                        report.float.closed = { bounds: floater.getBounds(), focusable: floater.isFocusable() };
                        report.float.page = await floater.webContents.executeJavaScript('({ state: document.body.dataset.state, buttons: document.querySelectorAll("#fab .fface").length })');
                        if (args.includes('--real-mouse')) {
                            report.tap = await realTap();
                        }
                        destroyFloat();
                    } finally {
                        writeJson(FILES.settings, saved);
                    }
                    const t = Date.now();
                    const wav = voice.downloaded() ? await voice.speak('Good evening, Maya.', settings().voice, lexicon()) : null;
                    report.voice = wav ? { bytes: wav.length, ms: Date.now() - t, lexicon: lexicon() } : 'not downloaded';
                    console.log('SELFTEST', JSON.stringify(report));
                    widget?.destroy();
                    app.quit();
                    return;
                }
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
                const data = await today();
                if (SNAP_MODE === 'widget-first') {
                    Object.assign(data, { todos: [], focus: null, pickUp: null, projects: [], counts: { open: 0, doneToday: 0 } });
                }
                win.webContents.send('fyx:open', { mode: snap.mode, demo: snap.demo, shot: snap.shot, agent: snap.agent, layout, auto: false, data, shortcut: 'Ctrl+Alt+Space' });
            });
            return;
        }
        prepare();
        registerKeys();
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
                void summon('today', true);
            }
            lockedAt = 0;
        });
        powerMonitor.on('resume', () => void summon('today', true));
        if (settings().wakeWord) {
            startWake();
        }
        loadStartApps();
        // A test build moved the floating button to the pill. The time and today belong to the widget, so it goes back once.
        if (settings().floatPillSeen && !settings().floatRoundBack) {
            saveSettings({ floatStyle: 'icon', floatRoundBack: true });
        }
        watchExtension();
        if (settings().setupDone) {
            if (settings().widget) {
                createWidget();
            }
            if (settings().float) {
                createFloat();
            }
        }
        for (const change of ['display-metrics-changed', 'display-added', 'display-removed']) {
            screen.on(change, () => floatUp() && !floatOpen && !floatDragging && floater.setBounds(floatHome()));
        }
        startGuardWatch();
        setInterval(checkReminders, 20000);
        checkReminders();
        watchAsks();
        noteUsage();
        setInterval(() => noteUsage(), 60 * 60 * 1000);
        // Alive: FreeAgentCoder's Fyx card says "running" only while this is fresh (written every 30 s, removed on quit).
        alive();
        setInterval(alive, 30_000);
        setInterval(() => void followAgent(), 2000);
        // The laptop voice is loaded and run once in the background, so the first answer doesn't wait seconds for it.
        if (settings().talk && voice.downloaded()) {
            setTimeout(() => void voice.speak('Hi.', settings().voice, lexicon()).catch(() => {}), 5000);
        }
        // Started at sign-in it counts as opening the laptop; started by hand it shows at once.
        // Started at sign-in it counts as opening the laptop (the widget greets, if it is up by then).
        win.webContents.once('did-finish-load', () => {
            // The very first start, right after installing: a short setup, and nothing else on the screen yet.
            if (!settings().setupDone) {
                void show('setup');
                return;
            }
            // The acceptance test of passive typing opens only the bar, over windows of its own.
            if (!args.includes('--passive-test')) {
                setTimeout(() => void summon('today', args.includes('--login')), 1500);
            }
        });
        if (TEST_HOME && args.includes('--passive-test')) {
            win.webContents.once('did-finish-load', () => setTimeout(() => {
                require('./test/passive-run')({
                    desk, show, hide, shortcutPressed, screen, settings, saveSettings, quit: () => app.quit(),
                    get win() { return win; },
                    get winMode() { return winMode; },
                    get passiveOn() { return !!passive; },
                    passiveSeen,
                    get floater() { return floater; },
                    get floatHiddenNow() { return floatHiddenNow; },
                    createFloat, destroyFloat, floatSet, floatAct, floatWanted, followFloat, applyCaptureProtection, captureNow, floatTrayItems,
                    today, createWidget, destroyWidget,
                    get widget() { return widget; },
                    get widgetReady() { return widgetReady; },
                });
            }, 1200));
        }
        if (TEST_HOME && args.includes('--ui-test')) {
            win.webContents.once('did-finish-load', () => setTimeout(() => {
                require('./test/ui-run')({
                    FILES, desk, settings, saveSettings, show, hide, today, tellNow, createWidget, destroyWidget, widgetAction, widgetLayout, placeWidget, createFloat, openFloatMenu, closeFloatMenu, floatSet, quit: () => app.quit(),
                    get win() { return win; },
                    get winMode() { return winMode; },
                    get widget() { return widget; },
                    get widgetReady() { return widgetReady; },
                    pauseDesk(on) { clearInterval(deskTimer); if (!on) { lastFront = 0; deskTimer = setInterval(followDesk, 200); } },
                    get floater() { return floater; },
                    get floatOpen() { return floatOpen; },
                    floatHome,
                    followFloat,
                    toggleWidgetMenu,
                    setWidgetAway,
                    shortcutPressed,
                    checkReminders,
                    get boxQuiet() { return boxQuiet; },
                    screen,
                    get floaterWindow() { return floater; },
                    checkMail,
                    mailTop,
                    context,
                    startUpdater,
                    get updater() { return updater; },
                    wallColors,
                    get floatTucked() { return floatTucked; },
                    widgetBounds,
                    started: testStarted,
                });
            }, 1200));
        }
        // For a quick check that it starts cleanly: --exit-after 8000.
        if (args.includes('--exit-after')) {
            setTimeout(() => app.quit(), Number(args[args.indexOf('--exit-after') + 1]) || 5000);
        }
    });
    app.on('will-quit', () => {
        stopPassive('quitting');
        globalShortcut.unregisterAll();
        stopWake();
        stopMedia?.();
        // The full app's heartbeat is the full app's: the companion closing beside it took it away (22 Nov), and for
        // half a minute FreeAgentCoder thought Fyx was not running.
        if (COMPANION) {
            return;
        }
        try {
            fs.unlinkSync(ALIVE);
        } catch {
            // Already gone.
        }
    });
    app.on('window-all-closed', (e) => e.preventDefault());
}
