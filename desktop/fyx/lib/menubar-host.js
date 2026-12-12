'use strict';

/**
 * The menu bar's windows (5 Dec 2026): the bar itself, a strip along the top of the main screen that Windows keeps
 * maximised windows out of, and one small window for whichever menu is open under it. main.js only creates this and
 * calls refresh(); everything else (settings, items, the app in front, Wi-Fi, menus) is handled here and in menubar.js.
 *
 * Battery rules (Fyx is being cut to under 1.5% of a core idle): nothing here loops. The app in front comes from a
 * Windows event, battery and network from the page's own events, the clock from a timeout to the next minute, Wi-Fi
 * from one read a minute while the bar shows it. Nothing moves while nothing happens.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const mb = require('./menubar');
const { createSys } = require('./menubar-sys');
const appbar = require('./appbar');
const notch = require('./notch');
const desk = require('./desk');

/** Room around a menu for its shadow (not on top: that edge touches the bar). */
const SHADOW = 14;
/** The one thin line left at the very top while the bar hides itself; touching it brings the bar back. */
const HIDE_STRIP = 3;
const WIFI_EVERY = 60_000;
/** The Chameleon look reads the colour under the bar this long after the front window changes, again once its opening has settled, and then every MATCH_EVERY while it is on. */
const MATCH_AFTER = 150;
const MATCH_SETTLED = 450;
const MATCH_EVERY = 1500;
/** After this many reads in a row that found nothing, the Chameleon look gives the bar back to the glass; one miss keeps the last colour so nothing flickers. */
const MATCH_MISSES = 3;

/**
 * ctx: { electron, settings(), saveSettings(patch), islandOn(), raiseIsland(), openCard(mode, extra), media, widgetOn(),
 *        setIsland(on), setWidget(on), tray(), log, snapshot: { path, mode } | null, quit() }
 * media: { now(), act(what), sound({ level, mute }) }, with agent() and focus() for the dot and the timer.
 * focusDo(what): 'start' (a 25 minute focus timer on the island) or 'stop' (whichever timer runs), for the Control Centre's Focus module.
 * sysctl: optional, replaces lib/sysctl.js (tests only).
 */
function createMenubarHost(ctx) {
    const { BrowserWindow, ipcMain, screen, nativeTheme, shell, app } = ctx.electron;
    const log = ctx.log || (() => undefined);
    const dir = path.join(__dirname, '..', 'ui');
    const preload = path.join(__dirname, '..', 'preload.js');
    const snap = ctx.snapshot || null;

    let bar = null;
    let panel = null;
    let strip = null;
    let panelId = '';
    let panelClosedAt = { id: '', at: 0 };
    let panelRect = { x: 0, w: 0 };
    let stopFront = () => undefined;
    let front = { name: 'Desktop' };
    let wifi = { state: 'none', name: '', signal: 0 };
    let wifiTimer = 0;
    let hour12 = true;
    let sys = { online: true, battery: null };
    let lastSig = '';
    let soon = 0;
    let revealed = true;
    let hideTimer = 0;
    let recentCache = [];
    // The top of the wallpaper the bar draws as its glass (main.js wallStrip), and whether it is being read now.
    let wall = null;
    let wallBusy = null; // the read that is going on now (a promise), so a page that asks meanwhile waits for it
    let wallAgain = false;
    let layoutSig = '';
    let fullscreen = false;
    let wired = false;
    // Chameleon (look 'match'): the colour read under the bar, { rgb, hex }, the timers that read it, and the reads in a row that found nothing.
    // In a picture (ctx.fakeMatch, from --match <hex>) it is made up, and nothing ever reads the screen.
    const fakeRgb = ctx.fakeMatch ? mb.parseHex(ctx.fakeMatch) : null;
    let match = fakeRgb ? { rgb: fakeRgb, hex: mb.toHex(fakeRgb) } : null;
    let matchTimer = 0;
    let matchSoon = 0;
    let matchLate = 0;
    let matchMisses = 0;
    // Apps on the bar: the icons found (path -> { icon, ok }), what each program is called to Windows (path -> keys), which saved apps have
    // a window open (by place in the saved list), the picker's last list (id -> app) and the timers that look.
    const iconCache = new Map();
    const keyCache = new Map();
    let running = [];
    let runSoon = 0;
    let warming = null;
    let pickList = [];
    // The Control Centre's system values and switches (lib/menubar-sys.js over lib/sysctl.js): read once when the panel opens (and once after the
    // bar starts), never on a timer. Loaded lazily inside a try; a picture (`snap`) never touches the computer. The open panel is told when a read
    // found something different; after Wi-Fi is switched, the connection check is read again once the adapter has settled.
    let primeTimer = 0;
    const sysc = createSys({
        load: () => ctx.sysctl || require('./sysctl'),
        disabled: !!snap,
        log,
        onChange: () => panelId === 'control' && sendPanel('control', true),
        onWifiSet: () => setTimeout(readWifi, 3500).unref?.(),
    });

    const mine = () => mb.readSettings(ctx.settings());
    const isOn = () => mine().menubar && process.platform === 'win32';
    const live = (w) => !!w && !w.isDestroyed();
    const lookOn = () => !!fakeRgb || mine().menubarLook === 'match';
    // Auto look: the text follows the wallpaper under the bar (light strip: black text), like macOS; with no picture, the system's choice.
    // Chameleon: the text follows the colour under the bar, by the same luminance point (0.179).
    const isDark = () => {
        if (lookOn() && match) {
            return mb.isDarkRgb(match.rgb);
        }
        return wall && typeof wall.light === 'boolean' ? !wall.light : nativeTheme.shouldUseDarkColors;
    };
    /** What is compared to know whether to send the bar its state again: the Chameleon colour travels by itself (mb:match), so it is not part of it. */
    const sigOf = (st) => JSON.stringify(st.match ? { ...st, match: '', dark: null } : st);
    const heightDip = () => mb.barHeight(ctx.islandOn(), notch.restMode(ctx.settings().islandRest));
    const primary = () => screen.getPrimaryDisplay();

    /** The strip wanted, in real pixels: full width of the main screen, the bar's height, flush with the top. */
    function rectFor() {
        const d = primary();
        const phys = screen.dipToScreenRect(null, d.bounds);
        return mb.stripRect(phys, mb.stripPx(heightDip(), d.scaleFactor));
    }

    /** The bar's own rectangle in the units Electron's windows use (device-independent pixels). */
    function barBounds(shown = true) {
        const d = primary();
        const h = shown ? heightDip() : HIDE_STRIP;
        return { x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: h };
    }

    // ---- What the bar and its panels are told ------------------------------------------------------------------

    function pageState() {
        const s = mine();
        const m = ctx.media.now();
        const f = ctx.focus();
        const look = fakeRgb ? 'match' : s.menubarLook;
        return {
            on: s.menubar,
            look,
            dark: mb.palette(look, s.menubarSolid, isDark()).dark,
            // The Chameleon colour, once one has been read; before that the bar is glass (so it never shows a wrong colour).
            match: look === 'match' && match ? match.hex : '',
            // The apps on the bar's left: { i: place in the saved list, name, icon, running }. Never a path.
            apps: appsForBar(),
            solid: s.menubarSolid,
            items: s.menubarItems,
            seconds: s.menubarSeconds,
            autoHide: s.menubarAutoHide,
            // The mark at the bar's top left (one of lib/menubar.js MARKS).
            icon: s.menubarIcon,
            // With the island on, the bar is taller (32 for the pill, 27 for the notch) and keeps a gap in its middle for it, the resting
            // shape plus 14 px each side (lib/notch.js); `shape` is how it rests.
            tall: ctx.islandOn(),
            notch: ctx.islandOn(),
            shape: notch.restMode(ctx.settings().islandRest),
            gap: notch.gapFor(ctx.settings().islandRest),
            app: front.name,
            agent: ctx.agent() || '',
            media: m ? { title: m.title, artist: m.artist || '', app: m.app || '', playing: !!m.playing } : null,
            volume: m && m.volume !== undefined ? { level: m.volume, muted: !!m.muted } : null,
            focus: f ? { endsAt: f.endsAt, paused: !!f.paused, left: f.left || 0 } : null,
            wifi,
            hour12,
            fullscreen,
        };
    }

    /** Sent to the bar when something it shows changed: nothing is sent when nothing did. */
    function refresh(now = false) {
        if (!live(bar)) {
            return;
        }
        clearTimeout(soon);
        soon = setTimeout(() => {
            const st = pageState();
            const sig = sigOf(st);
            if (sig !== lastSig) {
                lastSig = sig;
                bar.webContents.send('mb:state', st);
                if (panelId) {
                    sendPanel(panelId, true);
                }
            }
            // The Chameleon timer follows the settings (on only while it is wanted and the bar is in sight).
            syncMatchTimer();
            // The island joining or leaving changes the bar's height; put the strip right again.
            const lay = `${heightDip()}|${mine().menubarAutoHide}`;
            if (lay !== layoutSig) {
                layoutSig = lay;
                place();
                void loadWall();
            }
        }, now ? 0 : 120);
    }

    // ---- The wallpaper glass ------------------------------------------------------------------------------------

    const wallMsg = () => (wall ? { url: wall.url || '', color: wall.color || '', w: wall.w || 0, h: wall.h || 0, W: wall.W || 0, light: !!wall.light, full: wall.full || '' } : null);

    /** Reads the strip again (the wallpaper or the screen changed); the page and the text colour follow only if it differs. Never on a timer. */
    function loadWall(again = true) {
        if (!ctx.wallStrip) {
            return Promise.resolve();
        }
        if (wallBusy) {
            // A change that comes while one is being read is read once more after it; a page that only wants the answer joins the read.
            wallAgain = wallAgain || again;
            return wallBusy;
        }
        wallBusy = (async () => {
            try {
                const was = wall;
                wall = (await ctx.wallStrip(heightDip())) || null;
                if (live(bar) && (wall?.key || '') !== (was?.key || '')) {
                    bar.webContents.send('mb:wall', wallMsg());
                }
                if ((wall ? wall.light : null) !== (was ? was.light : null)) {
                    refresh(true);
                }
            } catch (error) {
                log(`menu bar wallpaper failed: ${error.message}`);
            } finally {
                wallBusy = null;
                if (wallAgain) {
                    wallAgain = false;
                    void loadWall();
                }
            }
        })();
        return wallBusy;
    }

    // ---- The Chameleon look: the colour under the bar ------------------------------------------------------------------
    // Read when the front window changes (150 ms after, and again once its opening has settled), when a display changes, when the bar slides
    // in, and every 1.5 s while the look is on and the bar is in sight. One screen read of a line (lib/desk.js screenColors), plain calls
    // only, each in a try: no hook, no callback. Sent to the page only when a channel moved by more than 6; never a flash: with nothing
    // read, the glass stays, and one empty read keeps the last colour.

    /** Where to read, in real pixels: a line 2 px under the bar's bottom edge, across its width, leaving out the island's stretch. */
    function matchPoints() {
        const d = primary();
        const sf = d.scaleFactor > 0 ? d.scaleFactor : 1;
        const phys = screen.dipToScreenRect(null, d.bounds);
        let skip = null;
        if (ctx.islandOn()) {
            const half = (notch.gapFor(ctx.settings().islandRest) * sf) / 2;
            skip = { from: phys.x + phys.width / 2 - half, to: phys.x + phys.width / 2 + half };
        }
        return mb.samplePoints({ left: phys.x, width: phys.width, top: phys.y, heightPx: mb.stripPx(heightDip(), sf), count: 24, skip });
    }

    function readMatch() {
        try {
            const rgb = mb.dominantColor(desk.screenColors(matchPoints()));
            return rgb ? { rgb, hex: mb.toHex(rgb) } : null;
        } catch (error) {
            log(`menu bar colour not read: ${error.message}`);
            return null;
        }
    }

    /** One read. `quiet`: the colour is kept but nothing is sent (the caller sends the state itself, right after). */
    function sampleMatch({ quiet = false } = {}) {
        if (fakeRgb || !live(bar) || !lookOn() || fullscreen) {
            return;
        }
        const next = readMatch();
        if (!next) {
            matchMisses += 1;
            if (match && matchMisses >= MATCH_MISSES) {
                match = null;
                matchMisses = 0;
                if (!quiet) {
                    refresh(true);
                }
            }
            return;
        }
        matchMisses = 0;
        if (match && !mb.colorsDiffer(match.rgb, next.rgb)) {
            return;
        }
        const had = !!match;
        match = next;
        if (quiet) {
            return;
        }
        if (!had) {
            // The first colour comes with the whole state and is drawn at once: nothing fades in over the glass.
            refresh(true);
            return;
        }
        if (live(bar)) {
            bar.webContents.send('mb:match', { color: match.hex, dark: mb.isDarkRgb(match.rgb) });
        }
        if (panelId) {
            sendPanel(panelId, true);
        }
    }

    /** The front window or a display changed: read after the window has drawn, and once more after its opening has settled. Timers only. */
    function sampleSoon() {
        if (fakeRgb || !lookOn()) {
            return;
        }
        clearTimeout(matchSoon);
        clearTimeout(matchLate);
        matchSoon = setTimeout(() => sampleMatch(), MATCH_AFTER);
        matchLate = setTimeout(() => sampleMatch(), MATCH_SETTLED);
    }

    /** The 1.5 s check exists only while it is wanted: Chameleon on, the bar in sight (not slid away, not hidden for a full-screen app). */
    function syncMatchTimer() {
        const want = !fakeRgb && live(bar) && lookOn() && !fullscreen && (!mine().menubarAutoHide || revealed) && bar.isVisible();
        if (want && !matchTimer) {
            matchTimer = setInterval(() => sampleMatch(), MATCH_EVERY);
        } else if (!want && matchTimer) {
            clearInterval(matchTimer);
            matchTimer = 0;
        }
    }

    function stopMatch() {
        clearInterval(matchTimer);
        clearTimeout(matchSoon);
        clearTimeout(matchLate);
        matchTimer = 0;
    }

    // ---- Apps on the bar ----------------------------------------------------------------------------------------
    // The list is settings (menubarApps: [{ name, path }], at most 8). A page is only ever told a place in it, never a path, and only a
    // path from the saved, checked list is ever opened. Icons are the shell's own (app.getFileIcon), kept in memory per path. Which apps have
    // a window is looked at on a front-window change and when the list changes, never on a timer.

    const savedApps = () => mine().menubarApps;
    const appData = () => process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');

    /** The icon of a file as a PNG data URL, found once per path and kept; { icon, ok } where ok is whether the file is still there. */
    async function iconFor(file) {
        const had = iconCache.get(file);
        if (had) {
            return had;
        }
        const found = { icon: '', ok: fs.existsSync(file) };
        if (found.ok) {
            // A shortcut's own icon is the plain "page with an arrow" unless it names one: its program's icon is the one people know, with no arrow on it.
            let source = file;
            if (/\.lnk$/i.test(file)) {
                try {
                    const target = shell.readShortcutLink(file).target;
                    if (/\.exe$/i.test(target || '') && fs.existsSync(target)) {
                        source = target;
                    }
                } catch {
                    // Not readable (a Store app's shortcut): its own icon is used.
                }
            }
            try {
                const img = await app.getFileIcon(source, { size: 'normal' });
                found.icon = img && !img.isEmpty() ? img.toDataURL() : '';
            } catch {
                found.icon = '';
            }
        }
        iconCache.set(file, found);
        return found;
    }

    /** What to tell an app's window by, from its program or its shortcut's target (read once). A shortcut Windows cannot read just opens. */
    function keysOf(file) {
        if (!keyCache.has(file)) {
            let keys = mb.appKeys('');
            try {
                if (/\.lnk$/i.test(file)) {
                    const link = shell.readShortcutLink(file);
                    keys = mb.appKeys(link.target, link.args);
                } else {
                    keys = mb.appKeys(file);
                }
            } catch {
                // A Store app's shortcut, or one that is gone: nothing to match.
            }
            keyCache.set(file, keys);
        }
        return keyCache.get(file);
    }

    /** The apps the bar shows: a place in the saved list, the name, the icon and whether a window is open. Apps whose icon is not found yet wait for it. */
    function appsForBar() {
        if (ctx.fakeApps) {
            return mb.fakeApps();
        }
        const out = [];
        savedApps().forEach((a, i) => {
            const got = iconCache.get(a.path);
            if (got && got.ok) {
                out.push({ i, name: a.name, icon: got.icon, running: !!running[i] });
            }
        });
        return out;
    }

    /** The icons of the saved apps are looked up (once each); the bar is told when they are in. */
    function warmIcons() {
        if (ctx.fakeApps || warming) {
            return;
        }
        const todo = savedApps().filter((a) => !iconCache.has(a.path));
        if (!todo.length) {
            return;
        }
        warming = Promise.all(todo.map((a) => iconFor(a.path)))
            .catch(() => undefined)
            .then(() => {
                warming = null;
                refreshRunning();
                refresh(true);
            });
    }

    /** One walk of the windows tells every saved app whether it has one open; the bar is told only if that changed. */
    function refreshRunning() {
        if (ctx.fakeApps) {
            return;
        }
        const list = savedApps();
        let next = [];
        if (list.length) {
            let exes = [];
            try {
                exes = desk.appWindows().map((w) => w.exe);
            } catch {
                exes = [];
            }
            next = mb.runningApps(list.map((a) => keysOf(a.path)), exes);
        }
        if (JSON.stringify(next) !== JSON.stringify(running)) {
            running = next;
            refresh(true);
        }
    }

    function runningSoon(ms = MATCH_AFTER) {
        if (ctx.fakeApps || !live(bar) || !savedApps().length) {
            return;
        }
        clearTimeout(runSoon);
        runSoon = setTimeout(refreshRunning, ms);
    }

    /**
     * A click on an app: its window comes to the front (restored first if minimised) when it has one, found by walking the windows from the top;
     * otherwise it is opened. `fresh` (New window) always opens it. Only a path from the saved list is ever opened.
     */
    function launchApp(index, fresh = false) {
        const a = Number.isInteger(index) ? savedApps()[index] : null;
        if (!a) {
            return;
        }
        closePanel();
        if (!fresh) {
            try {
                const keys = keysOf(a.path);
                const w = desk.appWindows().find((x) => mb.hasWindow(keys, [x.exe]));
                if (w) {
                    desk.focusWindow(w.hwnd);
                    runningSoon(300);
                    return;
                }
            } catch (error) {
                log(`menu bar: ${a.name} not brought forward: ${error.message}`);
            }
        }
        void shell.openPath(a.path).then((error) => error && log(`menu bar: could not open ${a.name}: ${error}`));
        runningSoon(2500);
    }

    /** The list as the person set it, saved after the same checks (the files must be there, no repeats, at most 8). */
    function writeApps(next) {
        ctx.saveSettings({ menubarApps: mb.cleanApps(next, { exists: fs.existsSync }) });
        running = [];
        warmIcons();
        refreshRunning();
        apply();
    }

    function removeApp(index) {
        const list = savedApps();
        if (list[index]) {
            writeApps(list.filter((_, i) => i !== index));
        }
    }

    /** The shortcuts pinned to the taskbar: the folder is only read. */
    function readPinned() {
        const folder = path.join(appData(), 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar');
        try {
            return fs.readdirSync(folder)
                .filter((n) => /\.lnk$/i.test(n))
                .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))
                .map((n) => ({ name: n.replace(/\.lnk$/i, ''), path: path.join(folder, n) }));
        } catch {
            return [];
        }
    }

    /** The Start menu's shortcuts (the person's own folder first, then everyone's), without uninstallers, help and readme links. Read only. */
    function readStartMenu() {
        const files = [];
        const walk = (folder, depth) => {
            let entries = [];
            try {
                entries = fs.readdirSync(folder, { withFileTypes: true });
            } catch {
                return;
            }
            for (const e of entries) {
                if (files.length > 4000) {
                    return;
                }
                const full = path.join(folder, e.name);
                if (e.isDirectory()) {
                    if (depth < 3) {
                        walk(full, depth + 1);
                    }
                } else if (/\.lnk$/i.test(e.name)) {
                    files.push({ name: e.name, path: full });
                }
            }
        };
        const programs = path.join('Microsoft', 'Windows', 'Start Menu', 'Programs');
        walk(path.join(appData(), programs), 0);
        walk(path.join(process.env.ProgramData || path.join(process.env.SystemDrive || 'C:', 'ProgramData'), programs), 0);
        return mb.startMenuList(files);
    }

    /**
     * What the Customise page may ask for about apps: 'pinned' (add the taskbar's), 'find' (the picker's list), 'add' / 'remove' / 'up' / 'down'
     * (by id or place), 'icons' (for rows it was shown). Always answers with the page's view again.
     */
    async function appsOp(req) {
        const op = String(req?.op || '');
        const list = savedApps();
        const out = {};
        if (op === 'pinned') {
            const found = readPinned();
            const have = new Set(list.map((a) => mb.pathKey(a.path)));
            const fresh = found.filter((f) => !have.has(mb.pathKey(f.path)));
            const take = fresh.slice(0, Math.max(0, mb.MAX_APPS - list.length));
            if (take.length) {
                writeApps([...list, ...take]);
            }
            out.note = !found.length ? 'No pinned apps found on your taskbar.' : !fresh.length ? 'Those are all on the bar already.' : !take.length ? `The bar holds ${mb.MAX_APPS} apps. Remove one to add more.` : take.length < fresh.length ? `Added ${take.length}. The bar holds ${mb.MAX_APPS}.` : `Added ${take.length} from your taskbar.`;
        } else if (op === 'find') {
            const have = new Set(list.map((a) => mb.pathKey(a.path)));
            pickList = readStartMenu().map((a, i) => ({ id: `s${i}`, name: a.name, path: a.path }));
            out.items = pickList.map((a) => ({ id: a.id, name: a.name, added: have.has(mb.pathKey(a.path)) }));
        } else if (op === 'add') {
            const item = pickList.find((a) => a.id === String(req.id));
            if (item && list.length < mb.MAX_APPS) {
                writeApps([...list, { name: item.name, path: item.path }]);
            } else if (item) {
                out.note = `The bar holds ${mb.MAX_APPS} apps. Remove one to add more.`;
            }
        } else if (op === 'remove') {
            removeApp(Number(req.index));
        } else if (op === 'up' || op === 'down') {
            const index = Number(req.index);
            if (Number.isInteger(index) && list[index]) {
                writeApps(mb.moveApp(list, index, op === 'up' ? -1 : 1));
            }
        } else if (op === 'icons') {
            out.icons = {};
            for (const id of (Array.isArray(req.ids) ? req.ids : []).slice(0, 60)) {
                const item = pickList.find((a) => a.id === String(id));
                if (item) {
                    out.icons[item.id] = (await iconFor(item.path)).icon;
                }
            }
            for (const i of (Array.isArray(req.indices) ? req.indices : []).slice(0, mb.MAX_APPS)) {
                if (list[Number(i)]) {
                    out.icons[`a${Number(i)}`] = (await iconFor(list[Number(i)].path)).icon;
                }
            }
        }
        return { ...out, view: view() };
    }

    /** The rows of "Apps on the bar" in Customise: place, name and icon (when it is found yet). No paths. */
    function appsView() {
        if (ctx.fakeApps) {
            return mb.fakeApps().map((a) => ({ index: a.i, name: a.name, icon: a.icon, missing: false }));
        }
        warmIcons();
        return savedApps().map((a, i) => ({ index: i, name: a.name, icon: iconCache.get(a.path)?.icon || '', missing: iconCache.get(a.path) ? !iconCache.get(a.path).ok : false }));
    }

    // ---- Panels -------------------------------------------------------------------------------------------------

    function fyxItems() {
        return mb.fyxMenu(recentCache.map((r) => r.name)).map((e) => (e.sep ? { kind: 'sep' } : { kind: 'action', cmd: e.id, label: e.label, shortcut: e.shortcut, sure: e.sure, sub: e.sub, empty: e.empty }));
    }

    /** The rows of each panel. Label left, value right, actions below with their shortcuts, as macOS draws a status item. */
    function itemsFor(id) {
        const st = pageState();
        const b = sys.battery;
        // The small menu of an app on the bar (right-click): open a new window of it, or take it off the bar. Places in the saved list only.
        const onBar = /^app:([0-7])$/.exec(id);
        if (onBar) {
            return { width: 180, items: savedApps()[Number(onBar[1])] ? [{ kind: 'action', cmd: `app-new:${onBar[1]}`, label: 'New Window' }, { kind: 'sep' }, { kind: 'action', cmd: `app-remove:${onBar[1]}`, label: 'Remove from Bar' }] : [] };
        }
        switch (id) {
            case 'fyxmenu':
                return { width: 240, items: fyxItems() };
            case 'media':
                return { width: 280, items: [{ kind: 'now', title: st.media?.title || 'Nothing playing', artist: st.media?.artist || '', playing: !!st.media?.playing }] };
            case 'wifi': {
                const rows = [];
                if (!sys.online) {
                    rows.push({ kind: 'row', label: 'Status', value: 'Not connected' });
                } else if (wifi.state === 'on') {
                    rows.push({ kind: 'row', label: 'Network', value: wifi.name || 'Wi-Fi' }, { kind: 'row', label: 'Signal', value: `${mb.signalWord(wifi.signal)} · ${wifi.signal}%` });
                } else {
                    rows.push({ kind: 'row', label: 'Status', value: wifi.state === 'none' ? 'Connected (wired)' : 'Connected' });
                }
                return { width: 260, items: [...rows, { kind: 'sep' }, { kind: 'action', cmd: 'wifi-settings', label: 'Network Settings…' }] };
            }
            case 'battery': {
                const pct = b ? `${Math.round(b.level * 100)}%` : 'Unknown';
                const left = b ? mb.timeLeft(b.charging ? b.chargingTime : b.dischargingTime) : '';
                return { width: 260, items: [{ kind: 'row', label: 'Battery', value: pct }, { kind: 'row', label: 'Power Source', value: b?.charging ? 'Power Adapter' : 'Battery' }, ...(left ? [{ kind: 'row', label: b?.charging ? 'Time to Full' : 'Time Left', value: left }] : []), { kind: 'sep' }, { kind: 'action', cmd: 'battery-settings', label: 'Battery Settings…' }] };
            }
            case 'volume':
                return { width: 260, items: [{ kind: 'row', label: 'Sound', value: st.volume ? (st.volume.muted ? 'Muted' : `${st.volume.level}%`) : 'Not available' }, ...(st.volume ? [{ kind: 'slider', value: st.volume.level, muted: st.volume.muted }, { kind: 'action', cmd: 'mute', label: st.volume.muted ? 'Unmute' : 'Mute' }] : []), { kind: 'sep' }, { kind: 'action', cmd: 'sound-settings', label: 'Sound Settings…' }] };
            case 'control':
                // The Control Centre (6 Dec 2026): drawn by the page from `cc`, from what is known now; the system's values are read once more in the background.
                return {
                    width: mb.CC_WIDTH,
                    cc: mb.ccView({
                        read: sysc.values().read, wifi, wifiRadio: sysc.values().wifi, bluetooth: sysc.values().bluetooth, dark: sysc.values().dark, brightness: sysc.values().brightness, volume: st.volume, media: st.media,
                        island: ctx.islandOn(), widget: ctx.widgetOn(), seconds: st.seconds, autohide: st.autoHide, focus: st.focus, now: Date.now(),
                    }),
                };
            case 'clock': {
                const d = new Date();
                const long = `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]}, ${d.getDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]} ${d.getFullYear()}`;
                return { width: 260, items: [{ kind: 'row', label: 'Today', value: long }, { kind: 'sep' }, { kind: 'action', cmd: 'time-settings', label: 'Date & Time Settings…' }] };
            }
            default:
                return { width: 240, items: [] };
        }
    }

    function sendPanel(id, update) {
        if (!live(panel)) {
            return;
        }
        panel.webContents.send('mb:panel', { id, update: !!update, dark: pageState().dark, solid: mine().menubarSolid, ...itemsFor(id) });
    }

    function readRecent() {
        try {
            const folder = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Recent');
            const files = fs.readdirSync(folder).filter((n) => /\.lnk$/i.test(n)).map((name) => {
                try {
                    return { name, mtime: fs.statSync(path.join(folder, name)).mtimeMs };
                } catch {
                    return { name, mtime: 0 };
                }
            });
            recentCache = mb.recentFrom(files, 8).map((r) => ({ ...r, path: path.join(folder, r.file) }));
        } catch {
            recentCache = [];
        }
    }

    function makePanel() {
        panel = new BrowserWindow({
            width: 300, height: 200, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
            skipTaskbar: true, hasShadow: false, fullscreenable: false, alwaysOnTop: true, backgroundColor: '#00000000',
            // Not throttled while hidden: its page must run to measure a menu before the window is shown again.
            webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false },
        });
        // Above the bar ('floating'), below the island ('pop-up-menu'): a menu never covers the island.
        panel.setAlwaysOnTop(true, 'torn-off-menu');
        ctx.keepOffTaskbar?.(panel);
        ctx.protect?.(panel);
        // Click anywhere else (another app, the desktop, the bar) and it closes: the same as macOS.
        panel.on('blur', () => closePanel());
        panel.on('closed', () => {
            panel = null;
            panelId = '';
        });
        panel.loadFile(path.join(dir, 'menubar.html'), { query: { role: 'panel' } });
    }

    function openPanel(id, rect) {
        // The press that closed this menu by blurring it also lands on the bar: it must not open it again.
        if (panelClosedAt.id === id && Date.now() - panelClosedAt.at < 300) {
            tellOpen();
            return;
        }
        if (panelId === id) {
            closePanel();
            return;
        }
        if (id === 'fyxmenu') {
            readRecent();
        }
        panelRect = { x: Number(rect?.x) || 0, w: Number(rect?.w) || 0 };
        panelId = id;
        tellOpen();
        clearTimeout(hideTimer);
        if (!live(panel)) {
            makePanel();
            panel.webContents.once('did-finish-load', () => panelId === id && sendPanel(id));
        } else {
            sendPanel(id);
        }
        // The Control Centre opens at once from what was last known; the system's values are asked for once, and the panel is told if they differ.
        if (id === 'control') {
            void sysc.refresh();
        }
    }

    /** The page measured its menu: the window is sized to it, put under its item, and shown with the keyboard. */
    function sizePanel(w, h) {
        if (!live(panel) || !panelId) {
            return;
        }
        const d = primary();
        const b = live(bar) ? bar.getBounds() : barBounds();
        const width = Math.ceil(w) + SHADOW * 2;
        const height = Math.ceil(h) + SHADOW;
        // Under its item, its edge lined up with the item's; kept on the screen.
        let x = b.x + panelRect.x - SHADOW - 5;
        x = Math.max(d.bounds.x, Math.min(x, d.bounds.x + d.bounds.width - width));
        panel.setBounds({ x, y: b.y + b.height, width, height });
        if (!panel.isVisible()) {
            panel.show();
            panel.focus();
            // A menu may sit above the bar but never over the island.
            ctx.raiseIsland();
        }
    }

    /** The bar highlights only the item whose menu is really open (owner, 6 Dec: the highlight stayed after a menu closed). */
    function tellOpen() {
        if (live(bar)) {
            bar.webContents.send('mb:openId', panelId);
        }
    }

    function closePanel() {
        if (panelId) {
            panelClosedAt = { id: panelId, at: Date.now() };
        }
        panelId = '';
        tellOpen();
        if (live(panel) && panel.isVisible()) {
            panel.hide();
        }
        // The bar hides again after a menu closes, if it hides by itself.
        if (mine().menubarAutoHide) {
            reveal(false, 700);
        }
    }

    // ---- Running a menu row ------------------------------------------------------------------------------------

    function runFile(file, args) {
        // Detached and unreferenced: the computer sleeping or restarting must not wait for Fyx.
        execFile(file, args, { windowsHide: true }, (error) => error && log(`menu bar: ${file} failed: ${error.message}`));
    }

    async function run(cmd, confirmed) {
        const c = mb.commandFor(cmd);
        // Restart, Shut Down and Sign Out run only after the panel's own "Are you sure?".
        if (c.type === 'run' && mb.needsConfirm(cmd) && !confirmed) {
            return { ok: false };
        }
        // The Control Centre's switches and sliders keep the panel open; the page answers them at once and is told how they really went.
        const stays = ['media', 'mute', 'toggle', 'radio', 'dark', 'brightness', 'focus'].includes(c.type);
        if (!stays) {
            closePanel();
        }
        let ok = true;
        switch (c.type) {
            case 'url':
                void shell.openExternal(c.url);
                break;
            case 'run':
                // Everything here is a program name from a fixed list in menubar.js, never text from a page.
                runFile(c.file, c.args);
                break;
            case 'recent': {
                const r = recentCache[c.index];
                if (r) {
                    void shell.openPath(r.path);
                }
                break;
            }
            case 'card':
                ctx.openCard(c.mode);
                break;
            case 'appnew':
                launchApp(c.index, true);
                break;
            case 'appremove':
                removeApp(c.index);
                break;
            case 'customise':
                ctx.openCard('settings', { demo: { settingsTab: 'basics', mbScreen: true } });
                break;
            case 'media':
                ctx.media.act(c.what === 'playpause' ? (ctx.media.now()?.playing ? 'pause' : 'play') : c.what);
                break;
            case 'mute':
                ctx.media.act('mute');
                break;
            case 'toggle':
                if (c.key === 'island') {
                    ctx.setIsland(!ctx.islandOn());
                } else if (c.key === 'widget') {
                    ctx.setWidget(!ctx.widgetOn());
                } else {
                    ctx.saveSettings({ [c.key]: !mine()[c.key] });
                    apply();
                }
                break;
            case 'radio':
                ok = await sysc.setRadio(c.kind, c.on);
                break;
            case 'dark':
                ok = await sysc.setDark(c.on);
                break;
            case 'brightness':
                // c.level is a whole number from 0 to 100 (commandFor checked it); a drag sends many, only the newest is set.
                ok = await sysc.setBrightness(c.level);
                // Nothing on the bar shows it, and the slider is where the person's hand is: the panel is only told if it failed.
                if (ok) {
                    return { ok };
                }
                break;
            case 'focus':
                // Fyx's own timer (main.js): starts a 25 minute focus, or stops whichever timer is running.
                ok = ctx.focusDo ? ctx.focusDo(c.what) !== false : false;
                break;
            default:
                break;
        }
        refresh(true);
        // The open Control Centre is told how it really went (a switch that failed goes back); a slider being dragged is left alone by the page.
        if (panelId === 'control' && stays) {
            sendPanel('control', true);
        }
        return { ok };
    }

    // ---- The strip and the bar window -------------------------------------------------------------------------

    function place() {
        if (!live(bar)) {
            return;
        }
        const s = mine();
        if (s.menubarAutoHide) {
            strip?.remove();
            strip = null;
            bar.setBounds(barBounds(revealed));
            return;
        }
        if (!strip) {
            strip = appbar.createAppBar({ win: bar, rectFor, log, onPlaced: () => ctx.raiseIsland(), onFullscreen: (on) => {
                fullscreen = on;
                if (live(bar)) {
                    if (on) {
                        bar.hide();
                    } else {
                        bar.showInactive();
                        ctx.raiseIsland();
                        sampleSoon();
                    }
                }
                // The Chameleon check stops while the bar is hidden for a full-screen app.
                syncMatchTimer();
            } });
        }
        if (!strip.registered()) {
            if (!strip.start()) {
                // No strip (not Windows, or Windows said no): the bar still shows, over the top, and covers a little.
                bar.setBounds(barBounds());
            }
        } else {
            strip.set();
        }
        ctx.raiseIsland();
        ctx.rehomeIsland();
    }

    /** Slides the bar down or up (automatic hiding): the window grows first, then the page slides; the reverse to hide. */
    function reveal(on, delay = 0) {
        clearTimeout(hideTimer);
        const go = () => {
            if (!live(bar) || !mine().menubarAutoHide || revealed === on) {
                return;
            }
            if (!on && panelId) {
                return;
            }
            revealed = on;
            if (on) {
                // Chameleon: the colour is read first, so the bar slides in already in the right one.
                sampleMatch();
                bar.setBounds(barBounds(true));
                bar.webContents.send('mb:reveal', true);
                ctx.raiseIsland();
            } else {
                bar.webContents.send('mb:reveal', false);
                // After the slide (0.42 s), the window shrinks to its thin line.
                setTimeout(() => live(bar) && !revealed && bar.setBounds(barBounds(false)), 460);
            }
            syncMatchTimer();
        };
        if (delay) {
            hideTimer = setTimeout(go, delay);
        } else {
            go();
        }
    }

    function makeBar() {
        const b = barBounds(!mine().menubarAutoHide);
        bar = new BrowserWindow({
            ...b, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
            skipTaskbar: true, hasShadow: false, fullscreenable: false, focusable: false, alwaysOnTop: true, backgroundColor: '#00000000',
            webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: false },
        });
        bar.setAlwaysOnTop(true, 'floating');
        // No acrylic (5 Dec 2026): Windows 11 turns acrylic into a flat grey the moment its window is not the active one, and this bar never
        // is, which is why it looked solid. The page draws the wallpaper's own top strip blurred behind the bar instead.
        ctx.keepOffTaskbar?.(bar);
        ctx.hookWall?.(bar);
        ctx.protect?.(bar);
        revealed = !mine().menubarAutoHide;
        bar.webContents.once('did-finish-load', () => {
            lastSig = '';
            layoutSig = `${heightDip()}|${mine().menubarAutoHide}`;
            void loadWall();
            place();
            // Chameleon: the colour is read before the bar is shown, so it never appears in the wrong one; the apps' icons are looked up now.
            sampleMatch({ quiet: true });
            warmIcons();
            bar.webContents.send('mb:state', pageState());
            lastSig = sigOf(pageState());
            if (!fullscreen) {
                bar.showInactive();
            }
            ctx.raiseIsland();
            syncMatchTimer();
            runningSoon(0);
            // Once, a few seconds after the bar starts (never on a timer after that): the Control Centre's first opening is then already right.
            if (!snap && mine().menubarItems.includes('control')) {
                clearTimeout(primeTimer);
                primeTimer = setTimeout(() => void sysc.refresh(), 4000);
                primeTimer.unref?.();
            }
        });
        bar.on('closed', () => {
            // However it went, the strip goes with it.
            strip?.remove();
            strip = null;
            bar = null;
            closePanel();
        });
        bar.loadFile(path.join(dir, 'menubar.html'), { query: { role: 'bar' } });
    }

    // ---- Wi-Fi, the clock's format, the app in front -----------------------------------------------------------

    function readWifi() {
        if (!live(bar) || !mine().menubarItems.includes('wifi')) {
            return;
        }
        execFile('netsh', ['wlan', 'show', 'interfaces'], { windowsHide: true, timeout: 5000 }, (error, out) => {
            const next = error ? { state: 'none', name: '', signal: 0 } : mb.parseWlan(out);
            if (JSON.stringify(next) !== JSON.stringify(wifi)) {
                wifi = next;
                refresh(true);
            }
        });
    }

    function readHour12() {
        execFile('reg', ['query', 'HKCU\\Control Panel\\International', '/v', 'sShortTime'], { windowsHide: true, timeout: 4000 }, (error, out) => {
            if (!error) {
                const pattern = /sShortTime\s+REG_SZ\s+(.+)/i.exec(out)?.[1] || '';
                const next = mb.hour12From(pattern);
                if (next !== hour12) {
                    hour12 = next;
                    refresh(true);
                }
            }
        });
    }

    function nameFront(hwnd) {
        // Timers only (this runs inside Windows' foreground event): the colour under the bar and the apps' windows are looked at a moment later.
        sampleSoon();
        runningSoon();
        const info = appbar.describe(hwnd);
        const name = mb.appName(info);
        if (name !== front.name) {
            front = { name };
            refresh(true);
        }
    }

    // ---- Turning it on and off ---------------------------------------------------------------------------------

    function apply() {
        if (!isOn()) {
            stop();
            return;
        }
        if (!live(bar)) {
            makeBar();
            stopFront = appbar.watchFront(nameFront);
            clearInterval(wifiTimer);
            wifiTimer = setInterval(readWifi, WIFI_EVERY);
            readWifi();
            readHour12();
            return;
        }
        layoutSig = '';
        clearTimeout(hideTimer);
        if (mine().menubarAutoHide) {
            revealed = false;
            bar.webContents.send('mb:reveal', false);
        } else {
            // Auto-hide switched off (owner, 6 Dec: on-then-off left the bar hidden): the page must slide back too.
            revealed = true;
            bar.setBounds(barBounds(true));
            bar.webContents.send('mb:reveal', true);
        }
        // A settings change (the look, the apps): the colour is read again before the page is told, and the icons are looked up.
        sampleMatch({ quiet: true });
        warmIcons();
        refresh(true);
        place();
        syncMatchTimer();
    }

    /** Off: the strip is given back first, then the windows go. Safe to call at any time, any number of times. */
    function stop() {
        clearInterval(wifiTimer);
        wifiTimer = 0;
        clearTimeout(hideTimer);
        clearTimeout(runSoon);
        clearTimeout(primeTimer);
        stopMatch();
        stopFront();
        stopFront = () => undefined;
        strip?.remove();
        strip = null;
        if (live(panel)) {
            panel.destroy();
        }
        panel = null;
        panelId = '';
        if (live(bar)) {
            bar.destroy();
        }
        bar = null;
        lastSig = '';
        // The island goes back to the top of the screen where it was.
        ctx.rehomeIsland?.();
    }

    /** The settings screen's picture of the bar: the six choices, the item list, and what the bar would show now. */
    function view() {
        // eslint-disable-next-line no-unused-vars
        const { menubarApps, ...s } = mine();
        const st = pageState();
        return { ...s, apps: appsView(), maxApps: mb.MAX_APPS, list: mb.itemList(s), marks: mb.MARKS.map(([id, label]) => ({ id, label })), dark: st.dark, preview: { ...st, on: true, autoHide: false, fullscreen: false, sys } };
    }

    function wire() {
        if (wired) {
            return;
        }
        wired = true;
        const fromBar = (e) => live(bar) && e.sender === bar.webContents;
        const fromPanel = (e) => live(panel) && e.sender === panel.webContents;
        ipcMain.handle('mb:state', () => pageState());
        ipcMain.handle('mb:view', () => view());
        // The page asks for the glass picture when it starts (and is told again on a change).
        ipcMain.handle('mb:wallNow', async (e) => {
            if (!fromBar(e) && !snap) {
                return null;
            }
            if (!wall) {
                await loadWall(false);
            }
            return wallMsg();
        });
        ipcMain.handle('mb:set', (_e, patch) => {
            ctx.saveSettings(mb.cleanPatch(patch));
            apply();
            ctx.tray();
            return view();
        });
        ipcMain.on('mb:sys', (e, v) => {
            if (!fromBar(e) || !v || typeof v !== 'object') {
                return;
            }
            const b = v.battery;
            sys = {
                online: v.online !== false,
                battery: b && Number.isFinite(b.level) ? { level: Math.max(0, Math.min(1, b.level)), charging: !!b.charging, chargingTime: Number(b.chargingTime) || 0, dischargingTime: Number(b.dischargingTime) || 0 } : null,
            };
            // Back online or off: Wi-Fi is read now instead of waiting up to a minute.
            readWifi();
            if (panelId === 'battery' || panelId === 'wifi') {
                sendPanel(panelId, true);
            }
        });
        ipcMain.on('mb:open', (e, id, rect) => {
            // An app's small menu is "app:<place in the saved list>"; only a place that exists opens.
            const appMenu = /^app:([0-7])$/.exec(String(id));
            if (fromBar(e) && (['fyxmenu', 'media', 'wifi', 'battery', 'volume', 'control', 'clock'].includes(id) || (appMenu && savedApps()[Number(appMenu[1])]))) {
                openPanel(id, rect);
            }
        });
        // A click on an app on the bar: only its place in the saved list comes from the page, and it is the host that finds what to open.
        ipcMain.on('mb:app', (e, index) => fromBar(e) && launchApp(Number(index)));
        // The Customise page's apps section (add, remove, move, the picker). Not the bar's or a menu's to call.
        ipcMain.handle('mb:apps', (e, req) => (fromBar(e) || fromPanel(e) ? { view: view() } : appsOp(req)));
        ipcMain.on('mb:agent', (e) => fromBar(e) && (closePanel(), ctx.openCard('today')));
        ipcMain.on('mb:closePanel', () => closePanel());
        ipcMain.on('mb:panelSize', (e, w, h) => fromPanel(e) && sizePanel(Number(w) || 0, Number(h) || 0));
        ipcMain.handle('mb:run', (e, cmd, confirmed) => (fromPanel(e) ? run(String(cmd || ''), confirmed === true) : { ok: false }));
        ipcMain.on('mb:volume', (e, level) => fromPanel(e) && Number.isFinite(level) && ctx.media.sound({ level: Math.max(0, Math.min(100, Math.round(level))) }));
        ipcMain.on('mb:hover', (e, over) => {
            if (fromBar(e)) {
                reveal(!!over, over ? 0 : 700);
            }
        });
        ipcMain.on('mb:painted', async (e) => {
            if (!snap || !live(ctx.snapWin) || e.sender !== ctx.snapWin.webContents) {
                return;
            }
            await new Promise((r) => setTimeout(r, 700));
            fs.writeFileSync(snap.path, (await ctx.snapWin.webContents.capturePage()).toPNG());
            ctx.quit();
        });
        nativeTheme.on('updated', () => live(bar) && refresh(true));
        for (const change of ['display-metrics-changed', 'display-added', 'display-removed']) {
            screen.on(change, () => {
                if (live(bar)) {
                    layoutSig = '';
                    refresh(true);
                    place();
                    strip?.setSoon();
                    void loadWall();
                    // The screen under the bar is different now.
                    sampleSoon();
                }
            });
        }
    }

    wire();

    return {
        apply,
        stop,
        refresh: () => refresh(),
        // The wallpaper changed: the glass and the text colour are read again (main.js tells it; nothing here watches).
        wallChanged: () => {
            void loadWall();
            sampleSoon();
        },
        view,
        windows: () => [bar, panel].filter(live),
        on: isOn,
        height: () => (isOn() && mine().menubarAutoHide ? 0 : heightDip()),
        /**
         * The top of the island's shape, in screen pixels, when it sits in the bar; null when there is no bar. The notch is flush with
         * the top (bar 27); the pill is centred in the 32 bar, 2 px down (like the owner's MacBook photo).
         */
        islandTop(display) {
            if (!isOn() || mine().menubarAutoHide || !ctx.islandOn() || !display || display.id !== primary().id) {
                return null;
            }
            return display.bounds.y + notch.islandTopFor(ctx.settings().islandRest, heightDip());
        },
    };
}

module.exports = { createMenubarHost };
