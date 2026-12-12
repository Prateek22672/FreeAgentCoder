'use strict';

/**
 * The optional top menu bar (5 Dec 2026, the owner: "like MacBook, users can turn it on or off, completely customisable,
 * and not complex"). Everything here is plain logic with no Electron in it, so it can be tested without a window: which
 * items show and in what order, what the app in front is called, what each menu row does, the colours of each look and
 * the strip of screen the bar reserves. The windows themselves live in menubar-host.js, the Windows calls in appbar.js.
 */

/** Every item the bar can show, in the order the person first sees them. [id, name in the customise list]. */
const ITEMS = [
    ['fyx', 'Fyx'],
    ['media', 'Now playing'],
    ['focus', 'Focus timer'],
    ['wifi', 'Wi-Fi'],
    ['battery', 'Battery'],
    ['volume', 'Sound'],
    ['control', 'Control Centre'],
    ['clock', 'Date and time'],
];
const ITEM_IDS = ITEMS.map(([id]) => id);

/** What the bar starts as. Off, so nobody gets a strip taken from their screen without asking. */
const DEFAULTS = {
    menubar: false,
    menubarLook: 'auto',
    menubarSolid: false,
    menubarItems: ['fyx', 'media', 'wifi', 'battery', 'volume', 'control', 'clock'],
    menubarSeconds: false,
    menubarAutoHide: false,
    // Apps pinned to the bar's left, after the front app's name: [{ name, path }], at most MAX_APPS, in the order the person set.
    menubarApps: [],
    // The mark at the bar's top left (one of MARKS); anything else is Fyx's own mark.
    menubarIcon: 'fac',
};

/** The marks the bar's top-left button can wear (6 Dec 2026), in the order the Customise screen shows them. [id, name]. 'fac' is the default. */
const MARKS = [
    ['fac', 'Fyx'],
    ['apple', 'Apple'],
    ['google', 'Google'],
    ['sphere', 'Fyx sphere'],
    ['spark', 'Spark'],
];
const MARK_IDS = MARKS.map(([id]) => id);
/** A mark id as saved: unknown or damaged falls back to Fyx's own mark. */
const cleanMark = (id) => (MARK_IDS.includes(id) ? id : DEFAULTS.menubarIcon);

/**
 * The looks (7 Dec 2026 adds 'match', shown as "Chameleon"): 'auto' is the wallpaper glass and stays the default, 'match' takes the
 * colour of whatever is under the bar (the app in front, or the wallpaper), 'light' and 'dark' are fixed.
 */
const LOOKS = ['auto', 'match', 'light', 'dark'];

const { BAR_PLAIN, NOTCH_H, barHeightFor } = require('./notch');
const wallLib = require('./wall');

// ---- Apps on the bar --------------------------------------------------------------------------------------------

const MAX_APPS = 8;
const APP_EXT = /\.(lnk|exe)$/i;
/** A Windows path that names its drive or its server: never a relative one, so what is launched is always one place. */
const isWinPath = (p) => /^[a-zA-Z]:[\\/]/.test(p) || /^\\\\[^\\]/.test(p);
const pathKey = (p) => String(p || '').trim().replace(/\//g, '\\').toLowerCase();

/** What to call an app from its file: a shortcut keeps its own name, a program gets the name people know it by. */
function appNameFromPath(file) {
    const f = String(file || '');
    if (/\.exe$/i.test(f)) {
        return appName({ exe: f });
    }
    return f.replace(/^.*[\\/]/, '').replace(/\.lnk$/i, '').trim();
}

/**
 * The apps list as it may be saved: only objects with a path that is one place on a drive and ends in .lnk or .exe, no repeat of a
 * path, at most MAX_APPS, in the order given. `exists(path)` (the real file check, given by the host when saving) drops what is not
 * there; without it only the shape is checked, which is what reading settings does (cheap, nothing touches the disk).
 */
function cleanApps(list, { exists } = {}) {
    if (!Array.isArray(list)) {
        return [];
    }
    const seen = new Set();
    const out = [];
    for (const raw of list) {
        if (out.length >= MAX_APPS) {
            break;
        }
        const p = typeof raw?.path === 'string' ? raw.path.trim() : '';
        if (!p || p.length > 520 || !isWinPath(p) || !APP_EXT.test(p) || seen.has(pathKey(p))) {
            continue;
        }
        if (typeof exists === 'function' && !exists(p)) {
            continue;
        }
        seen.add(pathKey(p));
        // eslint-disable-next-line no-control-regex
        const name = String(raw.name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) || appNameFromPath(p);
        out.push({ name, path: p });
    }
    return out;
}

/** One app moved up (dir -1) or down (+1) in the list; the same list when it cannot move. */
function moveApp(list, index, dir) {
    const to = index + (dir < 0 ? -1 : 1);
    if (!Array.isArray(list) || !Number.isInteger(index) || index < 0 || index >= list.length || to < 0 || to >= list.length) {
        return Array.isArray(list) ? list.slice() : [];
    }
    const next = list.slice();
    [next[index], next[to]] = [next[to], next[index]];
    return next;
}

/** Start-menu shortcuts that are not an app to open: uninstallers, help, readme, notes, licences, links to a website. */
const SKIP_SHORTCUT = /uninstall|\bhelp\b|read\s?me|release notes|what.?s new|documentation|\bmanual\b|licen[sc]e|\beula\b|changelog|\bwebsite\b|\bfaq\b|\bsupport\b|\bforum\b/i;
const skipShortcut = (name) => SKIP_SHORTCUT.test(String(name || ''));

/**
 * The picker's list from the Start menu's shortcut files ([{ name, path }], the person's own folder first): shortcuts only, none of the
 * skipped kinds, one per name, in alphabetical order.
 */
function startMenuList(files) {
    const seen = new Set();
    const out = [];
    for (const f of Array.isArray(files) ? files : []) {
        const name = String(f?.name || '').replace(/\.lnk$/i, '').trim();
        if (!name || !/\.lnk$/i.test(String(f?.path || '')) || skipShortcut(name) || seen.has(name.toLowerCase())) {
            continue;
        }
        seen.add(name.toLowerCase());
        out.push({ name, path: f.path });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** Programs too common to tell an app apart by their file name alone (the full path still counts). */
const GENERIC_EXE = new Set(['update.exe', 'launcher.exe', 'setup.exe', 'explorer.exe', 'cmd.exe', 'powershell.exe', 'pwsh.exe', 'rundll32.exe', 'msiexec.exe', 'java.exe', 'javaw.exe', 'node.exe', 'python.exe', 'pythonw.exe', 'conhost.exe', 'wscript.exe', 'cscript.exe']);

/**
 * What tells an app's window from another's: the program the shortcut or file points at, its file name, and for apps started through
 * an updater (`Update.exe --processStart Slack.exe`) the file name asked for. Lower case, one kind of slash.
 */
function appKeys(target, args = '') {
    const t = pathKey(target);
    const base = (p) => p.replace(/^.*\\/, '');
    const keys = { exe: '', names: [] };
    if (/\.exe$/.test(t)) {
        keys.exe = t;
        if (!GENERIC_EXE.has(base(t))) {
            keys.names.push(base(t));
        }
    }
    const started = /--process-?start(?:andwait)?[=\s]+"?([^"\s]+\.exe)"?/i.exec(String(args || ''));
    if (started) {
        keys.names.push(base(pathKey(started[1])));
    }
    return keys;
}

/** Whether one app has a window: its program is one of the windows' programs (paths as the windows report them). */
function hasWindow(keys, windowExes) {
    if (!keys || (!keys.exe && !keys.names.length)) {
        return false;
    }
    const exes = (windowExes || []).map(pathKey).filter(Boolean);
    return exes.some((w) => w === keys.exe || keys.names.some((n) => w.endsWith(`\\${n}`) || w === n));
}

/** For each app (in the saved order) whether it has an open window: one walk of the windows tells all of them. */
const runningApps = (keysList, windowExes) => (keysList || []).map((k) => hasWindow(k, windowExes));

/**
 * Which apps stay on the bar's left when the room is short: dropped from the END, whole, and before any system item on the right.
 * `widths` is what each app takes, `fixed` the mark and the app's name (never cut), `room` the px there is. How many stay.
 */
function appsThatFit(widths, fixed, room) {
    let n = widths.length;
    let total = fixed + widths.reduce((s, w) => s + w, 0);
    while (n > 0 && total > room) {
        n -= 1;
        total -= widths[n];
    }
    return n;
}

/** Four made-up apps for the pictures, never on a real bar: a little icon each (a rounded square with a letter), one with a window open. */
function fakeApps() {
    const icon = (colour, letter, ink = '#FFFFFF') => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${colour}"/><text x="16" y="22.5" font-family="Segoe UI,Arial,sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="${ink}">${letter}</text></svg>`)}`;
    return [
        { i: 0, name: 'Google Chrome', icon: icon('#EA4335', 'C'), running: false },
        { i: 1, name: 'Visual Studio Code', icon: icon('#0078D4', 'V'), running: true },
        { i: 2, name: 'Spotify', icon: icon('#1DB954', 'S', '#0B0B0C'), running: false },
        { i: 3, name: 'Notes', icon: icon('#FFCC00', 'N', '#0B0B0C'), running: false },
    ];
}

// ---- The Chameleon look: the colour under the bar ----------------------------------------------------------------

/**
 * The colour most of these samples share: each is cut to 4 bits a channel, the fullest bucket wins (the first one found wins a tie), and
 * the samples inside it are averaged. The mean would turn an orange wall with a few icons on it into mud; this stays orange. [r, g, b],
 * or null when there are no samples.
 */
function dominantColor(colors) {
    const buckets = new Map();
    for (const c of Array.isArray(colors) ? colors : []) {
        if (!Array.isArray(c) || c.length < 3) {
            continue;
        }
        const [r, g, b] = c.map((v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))));
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const at = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
        at.n += 1;
        at.r += r;
        at.g += g;
        at.b += b;
        buckets.set(key, at);
    }
    let best = null;
    for (const at of buckets.values()) {
        if (!best || at.n > best.n) {
            best = at;
        }
    }
    return best ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : null;
}

/** True when the colour is new enough to send on: any channel off by more than `tolerance` (6), or there was none before. */
const colorsDiffer = (a, b, tolerance = 6) => !a || !b || [0, 1, 2].some((i) => Math.abs(a[i] - b[i]) > tolerance);

const toHex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/** "#1F1F1F" (or "1f1f1f", or "#fff") as [31, 31, 31]; null for anything else. */
function parseHex(text) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(text || '').trim());
    if (!m) {
        return null;
    }
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** Dark text-and-icons colour or light: white on it when the colour is dark, by the same luminance point as the wallpaper glass (0.179). */
const isDarkRgb = (rgb) => !wallLib.isLight(wallLib.luminanceRgb(rgb[0], rgb[1], rgb[2]));

/** The two rows that are a pixel 2 below the bar. The sampled line sits just under the bar's bottom edge, on what the bar covers. */
const MATCH_GAP = 2;

/**
 * Where to read the screen: about `count` points along one line MATCH_GAP below the bar's bottom edge, spread over the bar's width,
 * leaving out the island's stretch (`skip` { from, to }, in the same pixels). All in real pixels. `left`/`width` are the bar's.
 */
function samplePoints({ left, width, top, heightPx, count = 24, skip = null, margin = 4 }) {
    const y = Math.round(top + heightPx + MATCH_GAP);
    const a = left + margin;
    const b = left + width - margin;
    if (!(b > a) || !(count >= 1)) {
        return [];
    }
    let segs = [[a, b]];
    if (skip && skip.to > skip.from) {
        segs = [[a, Math.min(b, skip.from)], [Math.max(a, skip.to), b]].filter(([s, e]) => e > s);
    }
    const total = segs.reduce((n, [s, e]) => n + (e - s), 0);
    const points = [];
    for (let i = 0; total > 0 && i < count; i++) {
        let t = ((i + 0.5) / count) * total;
        for (const [s, e] of segs) {
            if (t <= e - s) {
                points.push({ x: Math.round(s + t), y });
                break;
            }
            t -= e - s;
        }
    }
    return points;
}

/**
 * Bar height in px at 100% scaling: 24 alone; with the island in it 32 for the pill (and the line's live capsule) or 27 for the
 * notch (its own height). From lib/notch.js's SCALE.
 */
const BAR_HEIGHT = BAR_PLAIN;
const BAR_HEIGHT_ISLAND = NOTCH_H;
const barHeight = (islandOn, rest) => (islandOn ? barHeightFor(rest) : BAR_HEIGHT);

/** The saved items, kept to known ids, once each, in the saved order. An old or damaged file gets the defaults. */
function cleanItems(list) {
    if (!Array.isArray(list)) {
        return DEFAULTS.menubarItems.slice();
    }
    const seen = new Set();
    const out = [];
    for (const id of list) {
        if (ITEM_IDS.includes(id) && !seen.has(id)) {
            seen.add(id);
            out.push(id);
        }
    }
    return out;
}

/** The six choices as saved, each checked: anything missing or wrong falls back to its default. */
function readSettings(s = {}) {
    return {
        menubar: s.menubar === true,
        menubarLook: LOOKS.includes(s.menubarLook) ? s.menubarLook : DEFAULTS.menubarLook,
        menubarSolid: s.menubarSolid === true,
        menubarItems: cleanItems(s.menubarItems),
        menubarSeconds: s.menubarSeconds === true,
        menubarAutoHide: s.menubarAutoHide === true,
        menubarApps: cleanApps(s.menubarApps),
        menubarIcon: cleanMark(s.menubarIcon),
    };
}

/**
 * A change asked for by a page: only the six keys, only valid values. Nothing else can be saved through here. The apps list is NOT one
 * of them: a page can only ask the host to add, remove or move an app it was shown, so no page can name a program to launch.
 */
function cleanPatch(patch = {}) {
    const out = {};
    if (typeof patch.menubar === 'boolean') {
        out.menubar = patch.menubar;
    }
    if (LOOKS.includes(patch.menubarLook)) {
        out.menubarLook = patch.menubarLook;
    }
    for (const key of ['menubarSolid', 'menubarSeconds', 'menubarAutoHide']) {
        if (typeof patch[key] === 'boolean') {
            out[key] = patch[key];
        }
    }
    if (Array.isArray(patch.menubarItems)) {
        out.menubarItems = cleanItems(patch.menubarItems);
    }
    // An id that is not one of the marks is not saved at all (the bar then keeps the one it has, or the default).
    if (MARK_IDS.includes(patch.menubarIcon)) {
        out.menubarIcon = patch.menubarIcon;
    }
    return out;
}

/** The ids that show on the bar's right, in order. */
const visibleItems = (s) => readSettings(s).menubarItems;

/** The customise list: the ones on, in their order, then the ones off. [{ id, label, on }] */
function itemList(s) {
    const on = readSettings(s).menubarItems;
    const label = (id) => ITEMS.find(([i]) => i === id)[1];
    return [...on, ...ITEM_IDS.filter((id) => !on.includes(id))].map((id) => ({ id, label: label(id), on: on.includes(id) }));
}

/** One item turned on (at the end) or off. */
function toggleItem(s, id, on) {
    const now = readSettings(s).menubarItems.filter((i) => i !== id);
    return ITEM_IDS.includes(id) ? (on ? [...now, id] : now) : readSettings(s).menubarItems;
}

/** An item moved to a new place among the ones that are on (dragging in the customise list). */
function moveItem(s, id, toIndex) {
    const now = readSettings(s).menubarItems;
    if (!now.includes(id)) {
        return now;
    }
    const rest = now.filter((i) => i !== id);
    rest.splice(Math.max(0, Math.min(rest.length, toIndex)), 0, id);
    return rest;
}

// ---- The look ----------------------------------------------------------------------------------------------------

/** Apple's colours for light and dark (design/APPLE-LOOK.md section 2), plus the bar and menu backgrounds of the four looks. */
function palette(look, solid, systemDark) {
    const dark = look === 'dark' || (look !== 'light' && !!systemDark);
    const state = dark
        ? { green: '#30D158', orange: '#FF9230', red: '#FF4245', blue: '#0091FF', yellow: '#FFD600' }
        : { green: '#34C759', orange: '#FF8D28', red: '#FF383C', blue: '#0088FF', yellow: '#FFCC00' };
    return {
        dark,
        ...state,
        ink: dark ? '#FFFFFF' : '#000000',
        ink2: '#8E8E93',
        ink3: dark ? '#636366' : '#C7C7CC',
        // Solid: the macOS "reduce transparency" bar. See-through: the same grey, 82% opaque (and Windows acrylic behind it).
        bar: solid ? (dark ? '#1E1E1E' : '#F6F6F6') : dark ? 'rgba(30,30,30,.82)' : 'rgba(246,246,246,.82)',
        menu: solid ? (dark ? '#1C1C1E' : '#FFFFFF') : dark ? 'rgba(36,36,36,.82)' : 'rgba(246,246,246,.82)',
        sep: dark ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.10)',
        hover: dark ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.08)',
        surface2: dark ? '#2C2C2E' : '#F2F2F7',
    };
}

// ---- The strip of screen it reserves ----------------------------------------------------------------------------

/** The bar's height in real pixels on a screen scaled by `scale` (1.25 for 125%). Whole pixels, so nothing blurs. */
const stripPx = (heightDip, scale) => Math.max(1, Math.round(heightDip * (scale > 0 ? scale : 1)));

/**
 * The strip taken from the top of a display, in real pixels. `bounds` is the display's rectangle as Windows has it
 * (x, y, width, height in pixels), `heightPx` from stripPx. Full width, `heightPx` tall, flush with the top.
 */
function stripRect(bounds, heightPx) {
    return { left: bounds.x, top: bounds.y, right: bounds.x + bounds.width, bottom: bounds.y + heightPx };
}

/** Where Windows put the strip after it was asked (it may push it below another bar): the bottom is always top + height. */
const fitGranted = (granted, heightPx) => ({ ...granted, bottom: granted.top + heightPx });

// ---- The app in front ------------------------------------------------------------------------------------------

/** Names people know, by program file. Anything else gets its file name cleaned up. */
const KNOWN_APPS = {
    code: 'Visual Studio Code',
    'code - insiders': 'Visual Studio Code',
    chrome: 'Google Chrome',
    msedge: 'Microsoft Edge',
    firefox: 'Firefox',
    brave: 'Brave',
    opera: 'Opera',
    explorer: 'File Explorer',
    notepad: 'Notepad',
    'notepad++': 'Notepad++',
    winword: 'Word',
    excel: 'Excel',
    powerpnt: 'PowerPoint',
    outlook: 'Outlook',
    onenote: 'OneNote',
    teams: 'Microsoft Teams',
    ms: 'Microsoft Teams',
    slack: 'Slack',
    discord: 'Discord',
    spotify: 'Spotify',
    whatsapp: 'WhatsApp',
    telegram: 'Telegram',
    windowsterminal: 'Terminal',
    wt: 'Terminal',
    powershell: 'PowerShell',
    pwsh: 'PowerShell',
    cmd: 'Command Prompt',
    taskmgr: 'Task Manager',
    systemsettings: 'Settings',
    mspaint: 'Paint',
    calculatorapp: 'Calculator',
    photoshop: 'Photoshop',
    figma: 'Figma',
    postman: 'Postman',
    zoom: 'Zoom',
    vlc: 'VLC',
    obs64: 'OBS Studio',
    steam: 'Steam',
    sumatrapdf: 'SumatraPDF',
    acrord32: 'Adobe Acrobat',
    fyx: 'Fyx',
    electron: 'Fyx',
};

/** "node_modules-x64" style names turned into words: no extension, dashes and underscores as spaces, first letters up. */
function cleanExeName(file) {
    const base = String(file || '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').replace(/[_-]+/g, ' ').trim();
    if (!base) {
        return '';
    }
    return base.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/**
 * What to call the app in front. `exe` is its program path (or file name), `title` the window's words (used only for
 * apps that are all hosted by one program, like the Calculator), `cls` the window class (the desktop and taskbar).
 */
function appName({ exe = '', title = '', cls = '' } = {}) {
    if (cls === 'Progman' || cls === 'WorkerW' || cls === 'Shell_TrayWnd' || cls === 'Shell_SecondaryTrayWnd') {
        return 'Desktop';
    }
    const base = String(exe).replace(/^.*[\\/]/, '').replace(/\.exe$/i, '');
    const key = base.toLowerCase();
    if (key === 'applicationframehost' || key === 'wwahost') {
        const t = String(title).trim();
        return t || 'Windows app';
    }
    if (KNOWN_APPS[key]) {
        return KNOWN_APPS[key];
    }
    return cleanExeName(base) || 'Desktop';
}

// ---- What each menu row does ------------------------------------------------------------------------------------

const POWERSHELL = 'powershell.exe';
// Suspend, not hibernate, even where hibernation is on: the second argument is "force" (false), the third "disable wake" (false).
const SLEEP_SCRIPT = "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)";

/** Power commands that need a second "Are you sure?" in the panel before they run. */
const NEEDS_SURE = new Set(['restart', 'shutdown', 'signout']);
const needsConfirm = (cmd) => NEEDS_SURE.has(cmd);

/** Which settings page, store or system tool each command opens. Only names here: a page can never ask for an address. */
const OPENS = {
    about: 'ms-settings:about',
    settings: 'ms-settings:',
    store: 'ms-windows-store:',
    'wifi-settings': 'ms-settings:network-wifi',
    'battery-settings': 'ms-settings:batterysaver',
    'sound-settings': 'ms-settings:sound',
    'time-settings': 'ms-settings:dateandtime',
    // The Control Centre panel (6 Dec 2026): each module's own settings page, Windows' Nearby Sharing, and its screen clip.
    'bluetooth-settings': 'ms-settings:bluetooth',
    'nearby-settings': 'ms-settings:crossdevice',
    'display-settings': 'ms-settings:display',
    screenshot: 'ms-screenclip:',
};

/**
 * What a command means, as a description the host carries out. Nothing here runs anything, so a test can check every
 * command, including Sleep and Shut Down, without touching the computer.
 * { type: 'url', url } | { type: 'run', file, args } | { type: 'recent', index } | { type: 'card', mode }
 * | { type: 'media', what } | { type: 'mute' } | { type: 'set', patch } | { type: 'customise' }
 * | { type: 'radio', kind, on } | { type: 'dark', on } | { type: 'brightness', level } | { type: 'focus', what } | { type: 'none' }
 * The Control Centre's switches name the state they want ("radio:wifi:off"), never "toggle", so a second press cannot undo the first.
 */
function commandFor(cmd) {
    const id = String(cmd || '');
    if (OPENS[id]) {
        return { type: 'url', url: OPENS[id] };
    }
    switch (id) {
        case 'forcequit':
            return { type: 'run', file: 'taskmgr.exe', args: [] };
        case 'sleep':
            return { type: 'run', file: POWERSHELL, args: ['-NoProfile', '-NonInteractive', '-Command', SLEEP_SCRIPT] };
        case 'restart':
            return { type: 'run', file: 'shutdown.exe', args: ['/r', '/t', '0'] };
        case 'shutdown':
            return { type: 'run', file: 'shutdown.exe', args: ['/s', '/t', '0'] };
        case 'lock':
            return { type: 'run', file: 'rundll32.exe', args: ['user32.dll,LockWorkStation'] };
        case 'signout':
            return { type: 'run', file: 'shutdown.exe', args: ['/l'] };
        case 'fyx-card':
            return { type: 'card', mode: 'today' };
        case 'fyx-settings':
            return { type: 'card', mode: 'settings' };
        case 'customise':
            return { type: 'customise' };
        case 'media:playpause':
        case 'media:next':
        case 'media:prev':
            return { type: 'media', what: id.slice(6) };
        case 'mute':
            return { type: 'mute' };
        case 'toggle:seconds':
            return { type: 'toggle', key: 'menubarSeconds' };
        case 'toggle:autohide':
            return { type: 'toggle', key: 'menubarAutoHide' };
        case 'toggle:island':
            return { type: 'toggle', key: 'island' };
        case 'toggle:widget':
            return { type: 'toggle', key: 'widget' };
        // The Calculator: a program name from this list, never from a page.
        case 'calculator':
            return { type: 'run', file: 'calc.exe', args: [] };
        case 'dark:on':
        case 'dark:off':
            return { type: 'dark', on: id === 'dark:on' };
        case 'focus:start':
        case 'focus:stop':
            return { type: 'focus', what: id.slice(6) };
        default:
            break;
    }
    const radio = /^radio:(wifi|bluetooth):(on|off)$/.exec(id);
    if (radio) {
        return { type: 'radio', kind: radio[1], on: radio[2] === 'on' };
    }
    // Brightness is a whole number from 0 to 100 and nothing else (no sign, no decimals, no spaces).
    const bright = /^brightness:(\d{1,3})$/.exec(id);
    if (bright && Number(bright[1]) <= 100) {
        return { type: 'brightness', level: Number(bright[1]) };
    }
    const recent = /^recent:(\d{1,2})$/.exec(id);
    if (recent) {
        return { type: 'recent', index: Number(recent[1]) };
    }
    // The small menu of an app on the bar: a place in the saved list, never a path.
    const onBar = /^app-(new|remove):([0-7])$/.exec(id);
    return onBar ? { type: onBar[1] === 'new' ? 'appnew' : 'appremove', index: Number(onBar[2]) } : { type: 'none' };
}

/** The Fyx menu, as the Apple menu: rows in order. Restart, Shut Down and Sign Out carry the question they ask first. */
function fyxMenu(recent = []) {
    const sure = (title, button) => ({ title, button });
    return [
        { id: 'about', label: 'About This PC' },
        { sep: true },
        { id: 'settings', label: 'Settings…', shortcut: 'Win I' },
        { id: 'store', label: 'Microsoft Store…' },
        { id: 'recent', label: 'Recent Items', sub: recent.map((r, i) => ({ id: `recent:${i}`, label: r })), empty: 'No recent items' },
        { sep: true },
        { id: 'forcequit', label: 'Force Quit…', shortcut: 'Ctrl Shift Esc' },
        { sep: true },
        { id: 'sleep', label: 'Sleep' },
        { id: 'restart', label: 'Restart…', sure: sure('Restart your PC?', 'Restart') },
        { id: 'shutdown', label: 'Shut Down…', sure: sure('Shut down your PC?', 'Shut Down') },
        { sep: true },
        { id: 'lock', label: 'Lock Screen', shortcut: 'Win L' },
        { id: 'signout', label: 'Sign Out…', sure: sure('Sign out of Windows?', 'Sign Out') },
    ];
}

/** The newest `count` entries of the Windows Recent folder: shortcuts only, newest first, shown without ".lnk". */
function recentFrom(files, count = 8) {
    return files
        .filter((f) => /\.lnk$/i.test(f.name) && f.name.toLowerCase() !== 'desktop.ini')
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, count)
        .map((f) => ({ name: f.name.replace(/\.lnk$/i, ''), file: f.name }));
}

// ---- Values shown in the bar and its panels ---------------------------------------------------------------------

/** "Sat 5 Dec 9:34 PM", or 24 hours; seconds only when asked. Built by hand so it reads the same on every computer. */
function clockText(date, { seconds = false, hour12 = true } = {}) {
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
    const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][date.getMonth()];
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = seconds ? `:${String(date.getSeconds()).padStart(2, '0')}` : '';
    let time;
    if (hour12) {
        const h = date.getHours() % 12 || 12;
        time = `${h}:${mm}${ss} ${date.getHours() < 12 ? 'AM' : 'PM'}`;
    } else {
        time = `${String(date.getHours()).padStart(2, '0')}:${mm}${ss}`;
    }
    return `${day} ${date.getDate()} ${month} ${time}`;
}

/** Windows' short-time pattern ("h:mm tt" or "HH:mm") says 12 or 24 hours: a capital H means 24. */
const hour12From = (pattern) => !/H/.test(String(pattern || ''));

/** Reads `netsh wlan show interfaces`: { state: 'none' | 'off' | 'on', name, signal 0..100 }. Labels differ by language, so only the shapes are used. */
function parseWlan(text) {
    const t = String(text || '');
    if (!/:/.test(t) || /no wireless interface|not running/i.test(t)) {
        return { state: 'none', name: '', signal: 0 };
    }
    const state = /^\s*State\s*:\s*(\S.*)$/im.exec(t)?.[1]?.trim().toLowerCase() || '';
    const ssid = /^\s*SSID\s*:\s*(\S.*)$/im.exec(t)?.[1]?.trim() || '';
    const signal = Number(/^\s*Signal\s*:\s*(\d+)\s*%/im.exec(t)?.[1] ?? /(\d{1,3})\s*%/.exec(t)?.[1] ?? 0);
    const connected = state ? state === 'connected' : !!ssid;
    return connected ? { state: 'on', name: ssid, signal: Math.min(100, signal) } : { state: 'off', name: '', signal: 0 };
}

/** How good a signal is, in a word. */
const signalWord = (n) => (n >= 75 ? 'Excellent' : n >= 50 ? 'Good' : n >= 25 ? 'Fair' : 'Weak');

/** How many of the three arcs to draw. */
const signalArcs = (n) => (n >= 67 ? 3 : n >= 34 ? 2 : 1);

/** Minutes left as "1 h 20 min", or "" when the computer does not know. */
function timeLeft(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
        return '';
    }
    const m = Math.round(seconds / 60);
    return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}

/** The colour word for the battery: red at 20% and below unless it is charging. */
const batteryTone = (level, charging) => (!charging && level <= 0.2 ? 'red' : 'green');

// ---- The Control Centre panel (6 Dec 2026) ------------------------------------------------------------------------

/** How wide the panel is, in device-independent pixels. */
const CC_WIDTH = 340;

/** What lib/sysctl.js's getRadio said, as one of 'on' | 'off' | 'none' (anything else, or an older true/false, is read the same way). */
function radioState(v) {
    if (v === true || v === 'on') {
        return 'on';
    }
    return v === false || v === 'off' ? 'off' : 'none';
}

/** "18 min left", "1 h 05 min left", "Paused · 12 min"; a timer with under a minute left says so. Minutes are rounded up, as the bar's own timer does. */
function focusSub(f, now = Date.now()) {
    if (!f) {
        return '';
    }
    const ms = f.paused ? f.left : Math.max(0, f.endsAt - now);
    const m = Math.ceil(ms / 60000);
    const time = m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : m >= 1 ? `${m} min` : 'under a minute';
    return f.paused ? `Paused · ${time}` : `${time} left`;
}

/**
 * What the Control Centre panel draws, from what the host knows. Nothing here is invented: a value nobody could read is a module that is
 * not shown (`show: false`) or, until the first read has come back, one that waits (`wait: true`, dimmed, no value).
 *   in: { read (has the system been asked yet), wifi (netsh: { state, name }), wifiRadio, bluetooth, dark, brightness, volume, media,
 *         island, widget, seconds, autohide, focus, now }
 */
function ccView(i = {}) {
    const read = i.read === true;
    const wifiRadio = read ? radioState(i.wifiRadio) : 'unknown';
    const link = i.wifi && i.wifi.state === 'on';
    const noAdapter = !i.wifi || i.wifi.state === 'none';
    let wifi;
    // The radio's own answer wins over the connection check (which is read once a minute and may still say "connected" just after it was switched off).
    if (wifiRadio === 'off') {
        wifi = { show: true, on: false, wait: false, sub: 'Off' };
    } else if (link) {
        wifi = { show: true, on: true, wait: false, sub: i.wifi.name || 'Wi-Fi' };
    } else if (wifiRadio === 'unknown') {
        wifi = { show: true, on: false, wait: true, sub: '' };
    } else if (wifiRadio === 'on') {
        wifi = { show: true, on: true, wait: false, sub: 'Not connected' };
    } else {
        // The system could not say, and the connection check found no wireless adapter either: nothing to switch.
        wifi = { show: !noAdapter, on: false, wait: false, sub: 'Not connected' };
    }
    const btRadio = read ? radioState(i.bluetooth) : 'unknown';
    const bluetooth = btRadio === 'unknown'
        ? { show: true, on: false, wait: true, sub: '' }
        : { show: btRadio !== 'none', on: btRadio === 'on', wait: false, sub: btRadio === 'on' ? 'On' : 'Off' };
    const darkMode = !read
        ? { show: true, on: false, wait: true, sub: '' }
        : typeof i.dark === 'boolean'
            ? { show: true, on: i.dark, wait: false, sub: i.dark ? 'On' : 'Off' }
            : { show: false, on: false, wait: false, sub: '' };
    const brightness = read && Number.isFinite(i.brightness) ? Math.max(0, Math.min(100, Math.round(i.brightness))) : null;
    const v = i.volume && Number.isFinite(i.volume.level) ? { level: Math.max(0, Math.min(100, Math.round(i.volume.level))), muted: !!i.volume.muted } : null;
    const m = i.media && i.media.title ? { title: String(i.media.title), artist: String(i.media.artist || ''), playing: !!i.media.playing } : null;
    return {
        wifi, bluetooth, darkMode, brightness, volume: v, media: m,
        island: !!i.island, widget: !!i.widget, seconds: !!i.seconds, autohide: !!i.autohide,
        focus: { on: !!i.focus, sub: focusSub(i.focus, i.now) },
    };
}

module.exports = {
    ITEMS, ITEM_IDS, DEFAULTS, LOOKS, BAR_HEIGHT, BAR_HEIGHT_ISLAND, barHeight,
    MAX_APPS, pathKey, cleanApps, moveApp, appNameFromPath, skipShortcut, startMenuList, appKeys, hasWindow, runningApps, appsThatFit, fakeApps,
    dominantColor, colorsDiffer, toHex, parseHex, isDarkRgb, samplePoints, MATCH_GAP,
    MARKS, MARK_IDS, cleanMark, CC_WIDTH, radioState, focusSub, ccView,
    cleanItems, readSettings, cleanPatch, visibleItems, itemList, toggleItem, moveItem,
    palette, stripPx, stripRect, fitGranted,
    KNOWN_APPS, cleanExeName, appName,
    needsConfirm, commandFor, fyxMenu, recentFrom,
    clockText, hour12From, parseWlan, signalWord, signalArcs, timeLeft, batteryTone,
};
