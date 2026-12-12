'use strict';

/**
 * The widget's place on Windows: on the desktop, behind every app, the way Rainmeter's "On desktop" skins sit. Its owner
 * becomes the desktop window (the one holding the icons), and from then on nothing moves it in the stack but these
 * functions: not a click, not being focused, not Windows. It is lifted only while nothing but the desktop is showing, and
 * pushed back as soon as an app is in front (main.js, followDesk). It cannot be activated either, except while the person
 * types in it. That flag is set here on purpose: Electron's setFocusable also throws the keyboard at whichever window is
 * underneath, every time it is called. Electron has no such window level, so these few Windows calls go through koffi.
 */

const GWLP_HWNDPARENT = -8;
const HWND_NOTOPMOST = -2;
const HWND_BOTTOM = 1;
const GW_HWNDNEXT = 2;
// SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER
const KEEP = 0x1 | 0x2 | 0x10 | 0x200;
const SWP_NOZORDER = 0x4;
const WM_WINDOWPOSCHANGING = 0x46;
const GWL_EXSTYLE = -20;
const WS_EX_NOACTIVATE = 0x08000000;
const WS_EX_TOOLWINDOW = 0x80;
const HWND_TOP = 0;
const VK_LBUTTON = 1;
const VK_RBUTTON = 2;
const SW_SHOWNA = 8;

let api;
/** koffi itself, for the keyboard hook's callback. */
let kof;
function user32() {
    if (api !== undefined) {
        return api;
    }
    api = null;
    if (process.platform !== 'win32') {
        return api;
    }
    try {
        const koffi = require('koffi');
        kof = koffi;
        const lib = koffi.load('user32.dll');
        const kernel = koffi.load('kernel32.dll');
        koffi.struct('FYX_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
        // The low-level keyboard hook's event (KBDLLHOOKSTRUCT) and its callback (LowLevelKeyboardProc).
        koffi.struct('FYX_KBD', { vkCode: 'uint32_t', scanCode: 'uint32_t', flags: 'uint32_t', time: 'uint32_t', extra: 'uintptr_t' });
        // The low-level mouse hook's event (MSLLHOOKSTRUCT): where a button was pressed, in screen pixels.
        koffi.struct('FYX_MOUSE', { x: 'int32_t', y: 'int32_t', data: 'uint32_t', flags: 'uint32_t', time: 'uint32_t', extra: 'uintptr_t' });
        koffi.proto('intptr_t __stdcall FYX_LLKB(int code, uintptr_t w, void *l)');
        // A window coming to the front (WinEventProc), so passive typing ends the moment another app is in front.
        koffi.proto('void __stdcall FYX_WINEVENT(intptr_t hook, uint32_t event, intptr_t hwnd, int32_t obj, int32_t child, uint32_t thread, uint32_t time)');
        api = {
            GetWindowRect: lib.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ FYX_RECT *rect)'),
            FindWindowExW: lib.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)'),
            SetWindowLongPtrW: lib.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
            SetWindowPos: lib.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
            GetForegroundWindow: lib.func('intptr_t __stdcall GetForegroundWindow()'),
            GetClassNameW: lib.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ void *name, int max)'),
            GetTopWindow: lib.func('intptr_t __stdcall GetTopWindow(intptr_t hwnd)'),
            GetWindow: lib.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
            GetWindowLongPtrW: lib.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)'),
            IsIconic: lib.func('bool __stdcall IsIconic(intptr_t hwnd)'),
            GetWindowTextLengthW: lib.func('int __stdcall GetWindowTextLengthW(intptr_t hwnd)'),
            GetWindowTextW: lib.func('int __stdcall GetWindowTextW(intptr_t hwnd, _Out_ void *text, int max)'),
            ShowWindow: lib.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)'),
            SetForegroundWindow: lib.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)'),
            DwmGetWindowAttribute: koffi.load('dwmapi.dll').func('int __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ int *value, uint32_t size)'),
            GetAsyncKeyState: lib.func('short __stdcall GetAsyncKeyState(int key)'),
            keybd_event: lib.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)'),
            SetWindowsHookExW: lib.func('intptr_t __stdcall SetWindowsHookExW(int id, FYX_LLKB *fn, intptr_t mod, uint32_t thread)'),
            UnhookWindowsHookEx: lib.func('bool __stdcall UnhookWindowsHookEx(intptr_t hook)'),
            CallNextHookEx: lib.func('intptr_t __stdcall CallNextHookEx(intptr_t hook, int code, uintptr_t w, void *l)'),
            ToUnicodeEx: lib.func('int __stdcall ToUnicodeEx(uint32_t vk, uint32_t scan, uint8_t *state, _Out_ uint16_t *buf, int n, uint32_t flags, intptr_t hkl)'),
            GetKeyboardLayout: lib.func('intptr_t __stdcall GetKeyboardLayout(uint32_t thread)'),
            GetKeyState: lib.func('short __stdcall GetKeyState(int key)'),
            GetModuleHandleW: kernel.func('intptr_t __stdcall GetModuleHandleW(str16 name)'),
            SetWinEventHook: lib.func('intptr_t __stdcall SetWinEventHook(uint32_t min, uint32_t max, intptr_t mod, FYX_WINEVENT *fn, uint32_t pid, uint32_t tid, uint32_t flags)'),
            UnhookWinEvent: lib.func('bool __stdcall UnhookWinEvent(intptr_t hook)'),
            IsWindowVisible: lib.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
            GetWindowThreadProcessId: lib.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32_t *pid)'),
            GetWindowDisplayAffinity: lib.func('bool __stdcall GetWindowDisplayAffinity(intptr_t hwnd, _Out_ uint32_t *affinity)'),
            GetSystemMetrics: lib.func('int __stdcall GetSystemMetrics(int index)'),
            // Windows' own answer to "is a full-screen app on" (a video, a game, a presentation), as it uses to hold notifications.
            SHQueryUserNotificationState: koffi.load('shell32.dll').func('int __stdcall SHQueryUserNotificationState(_Out_ int *state)'),
            SendMessageTimeoutW: lib.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l, uint32_t flags, uint32_t ms, _Out_ uintptr_t *result)'),
            readMemory: kernel.func('void __stdcall RtlMoveMemory(_Out_ void *dest, intptr_t src, size_t n)'),
            writeMemory: kernel.func('RtlMoveMemory', 'void', ['intptr_t', 'void *', 'size_t']),
            OpenProcess: kernel.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
            CloseHandle: kernel.func('bool __stdcall CloseHandle(intptr_t handle)'),
            VirtualAllocEx: kernel.func('intptr_t __stdcall VirtualAllocEx(intptr_t process, intptr_t at, size_t size, uint32_t type, uint32_t protect)'),
            VirtualFreeEx: kernel.func('bool __stdcall VirtualFreeEx(intptr_t process, intptr_t at, size_t size, uint32_t type)'),
            ReadProcessMemory: kernel.func('bool __stdcall ReadProcessMemory(intptr_t process, intptr_t at, _Out_ void *into, size_t size, _Out_ size_t *read)'),
            RegisterApplicationRestart: kernel.func('int32_t __stdcall RegisterApplicationRestart(str16 cmd, uint32_t flags)'),
        };
    } catch {
        // Not on this computer: the widget is an ordinary window.
    }
    return api;
}

const RESTART_NO_PATCH = 4;
const RESTART_NO_REBOOT = 8;
/**
 * Asks Windows to start Fyx again if it ever crashes or hangs (after it has run a minute), with `args` added (5 Dec 2026:
 * a crash left the owner's desktop with no widget, island or menu bar until Fyx was started by hand). Not after an
 * update or a reboot: only a crash or a hang. True when Windows took it.
 */
function restartOnCrash(args = '') {
    const a = user32();
    try {
        return !!a?.RegisterApplicationRestart && a.RegisterApplicationRestart(args, RESTART_NO_PATCH | RESTART_NO_REBOOT) === 0;
    } catch {
        return false;
    }
}

/** A window's handle as a number, from Electron's getNativeWindowHandle(). */
function handleOf(win) {
    const b = win.getNativeWindowHandle();
    return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
}

function className(hwnd) {
    const a = user32();
    if (!a || !hwnd) {
        return '';
    }
    const buf = Buffer.alloc(512);
    const n = a.GetClassNameW(hwnd, buf, 256);
    return buf.toString('utf16le', 0, Math.max(0, n) * 2);
}

/** The window that holds the desktop icons: Program Manager, or the WorkerW Explorer sometimes moves them into. */
function desktopWindow() {
    const a = user32();
    if (!a) {
        return 0;
    }
    const progman = a.FindWindowExW(0, 0, 'Progman', null);
    if (progman && a.FindWindowExW(progman, 0, 'SHELLDLL_DefView', null)) {
        return progman;
    }
    for (let w = a.FindWindowExW(0, 0, 'WorkerW', null); w; w = a.FindWindowExW(0, w, 'WorkerW', null)) {
        if (a.FindWindowExW(w, 0, 'SHELLDLL_DefView', null)) {
            return w;
        }
    }
    return progman;
}

/** Nothing moves it in the stack but moveInStack below. */
function holdPlace(lParam) {
    const a = user32();
    const at = Number(lParam.readBigInt64LE(0));
    const pos = Buffer.alloc(40);
    a.readMemory(pos, at, 40);
    const flags = pos.readUInt32LE(32);
    if (!(flags & SWP_NOZORDER)) {
        pos.writeUInt32LE((flags | SWP_NOZORDER) >>> 0, 32);
        a.writeMemory(at, pos, 40);
    }
}

/**
 * Moves it, with holdPlace out of the way. It has to be: Windows would call back into JavaScript from inside this very
 * call, on koffi's own stack, which is not safe.
 */
function moveInStack(win, ...moves) {
    const a = user32();
    if (!a || win.isDestroyed()) {
        return;
    }
    const hwnd = handleOf(win);
    win.unhookWindowMessage(WM_WINDOWPOSCHANGING);
    for (const after of moves) {
        a.SetWindowPos(hwnd, after, 0, 0, 0, 0, KEEP);
    }
    win.hookWindowMessage(WM_WINDOWPOSCHANGING, (_w, l) => holdPlace(l));
}

/** Behind every app, just above the wallpaper. */
const toBack = (win) => moveInStack(win, HWND_NOTOPMOST, HWND_BOTTOM);
/** In sight: only while nothing but the desktop is showing. */
const lift = (win) => moveInStack(win, HWND_TOP);

/** Whether it may be activated. Only while the person is typing in it. */
function letKeyboard(win, on) {
    const a = user32();
    if (!a || win.isDestroyed()) {
        return;
    }
    const hwnd = handleOf(win);
    const style = Number(BigInt.asUintN(32, BigInt(a.GetWindowLongPtrW(hwnd, GWL_EXSTYLE))));
    a.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, (on ? style & ~WS_EX_NOACTIVATE : style | WS_EX_NOACTIVATE) >>> 0);
}

const WS_EX_APPWINDOW = 0x40000;

/**
 * Never a button on the taskbar (5 Dec: people saw "the agent" and "the island" there as running apps). Electron's
 * skipTaskbar only asks Explorer to drop the button that is there now (ITaskbarList::DeleteTab); it is not part of the
 * window, so Windows gives an unowned window a button again when it is shown after a hide, and Electron's
 * setFocusable(true) adds one on purpose. A tool window never gets one, so that is what every Fyx window is. It also keeps
 * Fyx out of Alt+Tab, which is right: Fyx is reached from its shortcut, its tray icon and its island.
 * Best before the window is first shown; harmless to repeat. True when the flag is on.
 */
function offTaskbar(win) {
    const a = user32();
    if (!a || !win || win.isDestroyed()) {
        return false;
    }
    const hwnd = handleOf(win);
    const style = Number(BigInt.asUintN(32, BigInt(a.GetWindowLongPtrW(hwnd, GWL_EXSTYLE))));
    const wanted = ((style | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW) >>> 0;
    if (wanted !== style) {
        a.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, wanted);
    }
    return true;
}

/**
 * What Windows itself holds for a window's capture setting (its display affinity: 0 none, 1 blacked out, 0x11 left out
 * of captures). Null when it cannot be read. Electron's isContentProtected() only repeats what it was asked.
 */
function displayAffinity(win) {
    const a = user32();
    if (!a?.GetWindowDisplayAffinity || !win || win.isDestroyed()) {
        return null;
    }
    try {
        const out = [0];
        return a.GetWindowDisplayAffinity(handleOf(win), out) ? Number(out[0]) : null;
    } catch {
        return null;
    }
}

let gdiApi;
function gdi() {
    if (gdiApi !== undefined) {
        return gdiApi;
    }
    gdiApi = null;
    if (!user32() || !kof) {
        return gdiApi;
    }
    try {
        const g = kof.load('gdi32.dll');
        const u = kof.load('user32.dll');
        gdiApi = {
            GetDC: u.func('intptr_t __stdcall GetDC(intptr_t hwnd)'),
            ReleaseDC: u.func('int __stdcall ReleaseDC(intptr_t hwnd, intptr_t hdc)'),
            GetPixel: g.func('uint32_t __stdcall GetPixel(intptr_t hdc, int x, int y)'),
            // For a whole line at once (the menu bar's Chameleon): one screen read into a one-pixel-high bitmap, the points read from that.
            CreateCompatibleDC: g.func('intptr_t __stdcall CreateCompatibleDC(intptr_t hdc)'),
            CreateCompatibleBitmap: g.func('intptr_t __stdcall CreateCompatibleBitmap(intptr_t hdc, int w, int h)'),
            SelectObject: g.func('intptr_t __stdcall SelectObject(intptr_t hdc, intptr_t obj)'),
            BitBlt: g.func('bool __stdcall BitBlt(intptr_t dest, int x, int y, int w, int h, intptr_t src, int sx, int sy, uint32_t rop)'),
            DeleteObject: g.func('bool __stdcall DeleteObject(intptr_t obj)'),
            DeleteDC: g.func('bool __stdcall DeleteDC(intptr_t hdc)'),
        };
    } catch {
        gdiApi = null;
    }
    return gdiApi;
}

/**
 * The screen's colours at these points (physical pixels), as [r, g, b]: what is behind the floating button, so it can
 * stand out from it (lib/contrast.js). A window kept out of captures is left out of these too, so it reads what is
 * under it. Points off every screen are skipped.
 */
function screenColors(points) {
    const g = gdi();
    if (!g) {
        return [];
    }
    let dc = 0;
    try {
        dc = g.GetDC(0);
        if (!dc) {
            return [];
        }
        // Points along one line (the menu bar's Chameleon look) are read with one screen read, not one each: on this computer every
        // GetPixel on the screen waited for the next frame (16.7 ms), so 24 points took 400 ms with the main thread stopped.
        if (points.length >= 4 && points.every((p) => Math.round(p.y) === Math.round(points[0].y))) {
            return lineColors(g, dc, points);
        }
        const out = [];
        for (const p of points) {
            const c = g.GetPixel(dc, Math.round(p.x), Math.round(p.y));
            if (c === 0xffffffff) {
                continue;
            }
            out.push([c & 0xff, (c >>> 8) & 0xff, (c >>> 16) & 0xff]);
        }
        return out;
    } catch {
        return [];
    } finally {
        if (dc) {
            try {
                g.ReleaseDC(0, dc);
            } catch {}
        }
    }
}

const SRCCOPY = 0x00cc0020;

/** The colours at points that share one y: the stretch of that line from the first x to the last copied once, then read from the copy. */
function lineColors(g, dc, points) {
    const xs = points.map((p) => Math.round(p.x));
    const y = Math.round(points[0].y);
    const x0 = Math.min(...xs);
    const width = Math.max(...xs) - x0 + 1;
    if (x0 < 0 || y < 0 || width > 16384) {
        return [];
    }
    let mem = 0;
    let bitmap = 0;
    let old = 0;
    try {
        mem = g.CreateCompatibleDC(dc);
        bitmap = mem ? g.CreateCompatibleBitmap(dc, width, 1) : 0;
        if (!mem || !bitmap) {
            return [];
        }
        old = g.SelectObject(mem, bitmap);
        if (!g.BitBlt(mem, 0, 0, width, 1, dc, x0, y, SRCCOPY)) {
            return [];
        }
        const out = [];
        for (const x of xs) {
            const c = g.GetPixel(mem, x - x0, 0);
            if (c !== 0xffffffff) {
                out.push([c & 0xff, (c >>> 8) & 0xff, (c >>> 16) & 0xff]);
            }
        }
        return out;
    } catch {
        return [];
    } finally {
        try {
            if (old) {
                g.SelectObject(mem, old);
            }
            if (bitmap) {
                g.DeleteObject(bitmap);
            }
            if (mem) {
                g.DeleteDC(mem);
            }
        } catch {
            // The handles go with the process anyway.
        }
    }
}

/** A Remote Desktop session: Chromium does not leave windows out of captures there. */
function remoteSession() {
    const a = user32();
    try {
        return !!a?.GetSystemMetrics && a.GetSystemMetrics(0x1000) !== 0;
    } catch {
        return false;
    }
}

/** Chromium's child window that takes the mouse for a page: is it there to take it? */
function pressable(win) {
    const a = user32();
    if (!a || win.isDestroyed() || !win.isVisible()) {
        return true;
    }
    const child = a.FindWindowExW(handleOf(win), 0, 'Chrome_RenderWidgetHostHWND', null);
    return !child || a.IsWindowVisible(child);
}

/**
 * Hidden and shown again without the focus, a window comes back with that child still hidden. The mouse then lands on the
 * window itself, which throws away every press while hovering still works: buttons that look fine and do nothing. It is
 * shown again here, and true says it had been lost.
 */
function keepPressable(win) {
    if (pressable(win)) {
        return false;
    }
    const a = user32();
    a.ShowWindow(a.FindWindowExW(handleOf(win), 0, 'Chrome_RenderWidgetHostHWND', null), SW_SHOWNA);
    return true;
}

/** Owned by the desktop, unable to take the focus and behind the apps, before it is ever shown. True when it worked. */
function pin(win) {
    const a = user32();
    const desktop = desktopWindow();
    if (!a || !desktop) {
        return false;
    }
    // A new owner can make Windows re-stack the window from inside this call, and so call holdPlace (JavaScript, then
    // koffi again) on koffi's own stack: the unsafe nesting moveInStack avoids. Off while the owner changes (5 Dec 2026,
    // a likely cause of Fyx dying with 0xc0000005 / BEX64 just after the widget was re-tied); toBack puts it back.
    win.unhookWindowMessage(WM_WINDOWPOSCHANGING);
    a.SetWindowLongPtrW(handleOf(win), GWLP_HWNDPARENT, desktop);
    letKeyboard(win, false);
    toBack(win);
    return true;
}

const GW_OWNER = 4;

/**
 * Still owned by the desktop that is there now. When Explorer restarts it makes a new desktop window, and a window owned by
 * the old one is left owned by nothing. Unowned, the widget sat in the stack on its own: a click on the wallpaper raised the
 * desktop over it, so it vanished, came back only while apps were being switched, and could not be pressed until Fyx was
 * restarted (5 Dec: Explorer restarted at 1:25 pm, Fyx had been up since 9:21; the log shows the widget fighting all day).
 */
function pinned(win) {
    const a = user32();
    if (!a || !win || win.isDestroyed()) {
        return true;
    }
    const owner = a.GetWindow(handleOf(win), GW_OWNER);
    // Still tied while its owner is a live desktop window. Explorer moves the icons between Program Manager and a WorkerW
    // (Show desktop, wallpaper changes), so "not the icons' window now" is not "untied": re-tying on every such flip
    // only churned. Untied is an owner that is gone (Explorer restarted) or not a desktop window at all.
    const cls = owner ? className(owner) : '';
    return cls === 'Progman' || cls === 'WorkerW';
}

const SHELL_CLASSES = /^(Progman|WorkerW|Shell_TrayWnd|Shell_SecondaryTrayWnd|Windows\.UI\.Core\.CoreWindow)$/;

/** Whether any app window is in sight, other than these. On Show Desktop none is: they are minimised. */
/** The taskbar, Start, the Alt+Tab switcher and the like: passing through, not somewhere to be. */
const PASSING_CLASSES = /^(?:Shell_TrayWnd|Shell_SecondaryTrayWnd|Windows\.UI\.Core\.CoreWindow|XamlExplorerHostIslandWindow|TopLevelWindowForOverflowXamlIsland|NotifyIconOverflowWindow|TaskListThumbnailWnd|ForegroundStaging|#32768)$/;
const isShell = (cls) => PASSING_CLASSES.test(String(cls || ''));

function appsShowing(except = []) {
    const a = user32();
    if (!a) {
        return true;
    }
    for (let h = a.GetTopWindow(0); h; h = a.GetWindow(h, GW_HWNDNEXT)) {
        if (!a.IsWindowVisible(h) || a.IsIconic(h) || except.includes(h) || !a.GetWindowTextLengthW(h)) {
            continue;
        }
        const style = Number(BigInt.asUintN(32, BigInt(a.GetWindowLongPtrW(h, GWL_EXSTYLE))));
        if (style & WS_EX_TOOLWINDOW || SHELL_CLASSES.test(className(h))) {
            continue;
        }
        // Cloaked: on another virtual desktop, or hidden by the shell.
        const cloaked = [0];
        a.DwmGetWindowAttribute(h, 14, cloaked, 4);
        if (!cloaked[0]) {
            return true;
        }
    }
    return false;
}

/** Brings the first app window whose title matches to the front, restored if minimised. False if there is none. */
function bringToFront(pattern) {
    const a = user32();
    if (!a) {
        return false;
    }
    const title = Buffer.alloc(1024);
    for (let h = a.GetTopWindow(0); h; h = a.GetWindow(h, GW_HWNDNEXT)) {
        if (a.IsWindowVisible(h) && a.GetWindowTextLengthW(h) > 0) {
            const n = a.GetWindowTextW(h, title, 512);
            if (pattern.test(title.toString('utf16le', 0, Math.max(0, n) * 2))) {
                if (a.IsIconic(h)) {
                    a.ShowWindow(h, 9);
                }
                a.SetForegroundWindow(h);
                return true;
            }
        }
    }
    return false;
}

/**
 * The windows an app has open, front to back, as [{ hwnd, exe }] (7 Dec 2026, for the apps on the menu bar): every top-level window that
 * is visible, has a title, is not a tool window (the taskbar's own list leaves those out too) and is not cloaked. A minimised window
 * counts, it is still open. Plain calls walking from the top (GetTopWindow, then GW_HWNDNEXT): no EnumWindows, no callback. `exe` is the
 * program's path, read once per process.
 */
function appWindows() {
    const a = user32();
    if (!a) {
        return [];
    }
    const appbar = require('./appbar');
    const exeByPid = new Map();
    const out = [];
    try {
        for (let h = a.GetTopWindow(0), n = 0; h && n < 1000; h = a.GetWindow(h, GW_HWNDNEXT), n++) {
            if (!a.IsWindowVisible(h) || !a.GetWindowTextLengthW(h)) {
                continue;
            }
            const style = Number(BigInt.asUintN(32, BigInt(a.GetWindowLongPtrW(h, GWL_EXSTYLE))));
            if ((style & WS_EX_TOOLWINDOW && !(style & WS_EX_APPWINDOW)) || SHELL_CLASSES.test(className(h))) {
                continue;
            }
            const cloaked = [0];
            a.DwmGetWindowAttribute(h, 14, cloaked, 4);
            if (cloaked[0]) {
                continue;
            }
            const pid = [0];
            a.GetWindowThreadProcessId(h, pid);
            if (!exeByPid.has(pid[0])) {
                exeByPid.set(pid[0], appbar.exeOf(h));
            }
            out.push({ hwnd: h, exe: exeByPid.get(pid[0]) });
        }
    } catch {
        // A window that vanishes mid-walk ends the walk with what it has.
    }
    return out;
}

/** One window to the front, restored first if it is minimised. True when Windows took it. */
function focusWindow(hwnd) {
    const a = user32();
    if (!a || !hwnd) {
        return false;
    }
    try {
        if (a.IsIconic(hwnd)) {
            a.ShowWindow(hwnd, 9);
        }
        return !!a.SetForegroundWindow(hwnd);
    } catch {
        return false;
    }
}

/** A mouse button is held down (for closing a menu with a click elsewhere, without taking the keyboard). */
function mouseDown() {
    const a = user32();
    // Held now, or pressed since the last look: a quick tap on a touchpad can come and go between two looks.
    return !!a && (!!(a.GetAsyncKeyState(VK_LBUTTON) & 0x8001) || !!(a.GetAsyncKeyState(VK_RBUTTON) & 0x8001));
}

/** How tall the taskbar is, in screen pixels, even while it has hidden itself. */
function taskbarHeight() {
    const a = user32();
    if (!a) {
        return 0;
    }
    const bar = a.FindWindowExW(0, 0, 'Shell_TrayWnd', null);
    const rect = {};
    if (!bar || !a.GetWindowRect(bar, rect)) {
        return 0;
    }
    const tall = rect.bottom - rect.top;
    return rect.right - rect.left > tall ? tall : 0;
}

/** The keyboard back to a window that had it. */
function giveKeyboard(hwnd) {
    const a = user32();
    return !!a && !!hwnd && a.SetForegroundWindow(hwnd);
}

/**
 * Where the desktop icons are, in screen pixels: their top-left corners and the size of an icon's square. Null when it
 * cannot be read; no icons when they are hidden. The list lives in Explorer, so it answers into a little memory there.
 */
function desktopIcons() {
    const a = user32();
    const desktop = desktopWindow();
    const view = a && desktop ? a.FindWindowExW(desktop, 0, 'SHELLDLL_DefView', null) : 0;
    const list = view ? a.FindWindowExW(view, 0, 'SysListView32', null) : 0;
    if (!list) {
        return null;
    }
    const ask = (msg, w = 0, l = 0) => {
        const out = [0];
        // SMTO_ABORTIFHUNG, so a stuck Explorer never stalls Fyx.
        return a.SendMessageTimeoutW(list, msg, w, l, 0x2, 300, out) ? Number(out[0]) : -1;
    };
    const spacing = ask(0x1033);
    const cell = spacing > 0 ? { width: spacing & 0xffff, height: (spacing >>> 16) & 0xffff } : { width: 114, height: 150 };
    if (!a.IsWindowVisible(list)) {
        return { icons: [], cell };
    }
    const count = Math.min(ask(0x1004), 2000);
    if (count <= 0) {
        return { icons: [], cell };
    }
    const pid = [0];
    a.GetWindowThreadProcessId(list, pid);
    // PROCESS_VM_OPERATION | PROCESS_VM_READ
    const process = a.OpenProcess(0x8 | 0x10, false, pid[0]);
    if (!process) {
        return null;
    }
    const icons = [];
    try {
        const remote = a.VirtualAllocEx(process, 0, 8, 0x3000, 0x4);
        if (!remote) {
            return null;
        }
        const origin = {};
        a.GetWindowRect(list, origin);
        const point = Buffer.alloc(8);
        let hung = false;
        for (let i = 0; i < count; i++) {
            const got = ask(0x1010, i, remote);
            // Explorer not answering (it is restarting): stop at once. Waiting out every icon in turn froze Fyx for 8.6 s
            // when Explorer restarted on 5 Dec.
            if (got < 0) {
                hung = true;
                break;
            }
            if (got > 0 && a.ReadProcessMemory(process, remote, point, 8, [0])) {
                icons.push({ x: point.readInt32LE(0) + origin.left, y: point.readInt32LE(4) + origin.top });
            }
        }
        a.VirtualFreeEx(process, remote, 0, 0x8000);
        if (hung) {
            return null;
        }
    } finally {
        a.CloseHandle(process);
    }
    return { icons, cell };
}

/** The window in front and its kind: the desktop itself, or anything else. */
function foreground() {
    const a = user32();
    if (!a) {
        return null;
    }
    const hwnd = a.GetForegroundWindow();
    const cls = className(hwnd);
    return { hwnd, cls, desktop: cls === 'Progman' || cls === 'WorkerW', visible: !!hwnd && !!a.IsWindowVisible(hwnd) };
}

/** The words on the window in front. Read only to tell what kind of app it is; never kept. */
function frontTitle() {
    const a = user32();
    if (!a) {
        return '';
    }
    const hwnd = a.GetForegroundWindow();
    const size = a.GetWindowTextLengthW(hwnd);
    if (!size) {
        return '';
    }
    const words = Buffer.alloc((size + 1) * 2);
    a.GetWindowTextW(hwnd, words, size + 1);
    return words.toString('utf16le').replace(/\0.*$/s, '');
}

/** Whether this window sits above that one. */
function isAbove(win, hwnd) {
    const a = user32();
    if (!a || win.isDestroyed()) {
        return false;
    }
    for (let h = a.GetWindow(handleOf(win), GW_HWNDNEXT); h; h = a.GetWindow(h, GW_HWNDNEXT)) {
        if (h === hwnd) {
            return true;
        }
    }
    return false;
}

const GW_HWNDPREV = 3;

/**
 * Keeps these windows (the menu bar and its menus) right under that one (the island) (5 Dec 2026, the owner: "the island
 * is getting overlapped by the nav"). Both are always on top, and Windows keeps no order among those but the last one
 * raised, so this looks up from the island, through the few always-on-top windows above it, and moves only a window of
 * these that really is above it, to just under the island: no other app's always-on-top window is moved, and nothing is
 * raised over anyone. None of these windows hooks a message, so no JavaScript runs inside SetWindowPos. How many moved.
 */
function keepUnder(wins, top) {
    const a = user32();
    if (!a || !top || top.isDestroyed() || !top.isVisible()) {
        return 0;
    }
    const topHwnd = handleOf(top);
    const mine = new Set(wins.filter((w) => w && !w.isDestroyed() && w.isVisible()).map((w) => handleOf(w)));
    if (!mine.size) {
        return 0;
    }
    // Looked up first and moved after: moving while walking would change the walk.
    const above = [];
    for (let h = a.GetWindow(topHwnd, GW_HWNDPREV), n = 0; h && n < 500; h = a.GetWindow(h, GW_HWNDPREV), n++) {
        if (mine.has(h)) {
            above.push(h);
        }
    }
    // The highest first, so the last one moved (the lowest found: a menu sits above the bar) ends right under the island.
    for (const h of above) {
        a.SetWindowPos(h, topHwnd, 0, 0, 0, 0, KEEP);
    }
    return above.length;
}

/** The window in front, in screen pixels, and whether it is the desktop itself. */
/**
 * A full-screen app is in front, by Windows' own measure (0.8.52): a video, a game or a presentation, never a maximised
 * window (the owner, 29 Nov: the island came and went as a maximised VS Code, with the taskbar hidden, filled the screen).
 * Undefined where Windows cannot say.
 */
function fullscreenApp() {
    const u = user32();
    if (!u?.SHQueryUserNotificationState) {
        return undefined;
    }
    try {
        const out = [0];
        if (u.SHQueryUserNotificationState(out) !== 0) {
            return undefined;
        }
        // 2 busy (a full-screen app), 3 a full-screen game, 4 presentation mode.
        return out[0] === 2 || out[0] === 3 || out[0] === 4;
    } catch {
        return undefined;
    }
}

function frontRect() {
    const a = user32();
    if (!a) {
        return null;
    }
    const hwnd = a.GetForegroundWindow();
    const r = {};
    if (!hwnd || !a.GetWindowRect(hwnd, r)) {
        return null;
    }
    const cls = className(hwnd);
    return { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top, desktop: cls === 'Progman' || cls === 'WorkerW' || cls === 'Shell_TrayWnd' };
}

/** Where a window is in the stacking order, 0 at the top (for the self-test). */
function depth(hwnd) {
    const a = user32();
    if (!a) {
        return -1;
    }
    let i = 0;
    for (let w = a.GetTopWindow(0); w; w = a.GetWindow(w, GW_HWNDNEXT), i++) {
        if (w === hwnd) {
            return i;
        }
    }
    return -1;
}

/**
 * A media key, pressed as the keyboard's own: play/pause, next, previous or mute. Windows sends it to whatever is
 * playing (a browser's video, Spotify, VLC), so Fyx needs no hook into any of them.
 */
const MEDIA_KEYS = { playpause: 0xb3, next: 0xb0, prev: 0xb1, mute: 0xad };
function mediaKey(name) {
    const a = user32();
    const vk = MEDIA_KEYS[name];
    if (!a?.keybd_event || !vk) {
        return false;
    }
    // Extended key, down then up.
    a.keybd_event(vk, 0, 1, 0);
    a.keybd_event(vk, 0, 1 | 2, 0);
    return true;
}

/**
 * Ctrl with one letter, pressed as the keyboard's own, into the box that has the keyboard (the writing dot, 12 Dec 2026: Ctrl+A
 * then Ctrl+V puts the new words in a chat box the way the person would). Not while they hold a key of their own: false then.
 */
const VK_CONTROL = 0x11;
const VK_SHIFT = 0x10;
const VK_MENU = 0x12;
function ctrlKey(letter) {
    const a = user32();
    const vk = String(letter || '').toUpperCase().charCodeAt(0);
    if (!a?.keybd_event || !(vk >= 0x41 && vk <= 0x5a)) {
        return false;
    }
    // A key of their own held down (Shift, Alt) would make it a different shortcut.
    if (a.GetAsyncKeyState && [VK_SHIFT, VK_MENU].some((k) => a.GetAsyncKeyState(k) & 0x8000)) {
        return false;
    }
    a.keybd_event(VK_CONTROL, 0, 0, 0);
    a.keybd_event(vk, 0, 0, 0);
    a.keybd_event(vk, 0, 2, 0);
    a.keybd_event(VK_CONTROL, 0, 2, 0);
    return true;
}

// ---- Passive typing (0.8.41, lib/passive.js): a low-level keyboard hook while Fyx's bar is open, and only then ----

const WH_KEYBOARD_LL = 13;
const WM_KEYDOWN = 0x100;
const WM_SYSKEYDOWN = 0x104;
const LLKHF_INJECTED = 0x10;
/** The one hook there may be: { handle, cb }. A second is never installed. */
let kbHook = null;
/** How many hooks were put in and taken out, for the acceptance test (the two are equal whenever the bar is closed). */
const hookCount = { installed: 0, removed: 0, mouseInstalled: 0, mouseRemoved: 0 };
/** Who hears the hooks now (null while unhooked); the callbacks themselves read these, so one callback serves every hook. */
let kbOnKey = null;
let msOnPress = null;
/**
 * Native callbacks, made once and kept for the life of the app (5 Dec 2026). Freeing one (koffi.unregister) while Windows
 * may still call it, from a queued event or from inside the very call that unhooks it (a key that closes the bar), sent
 * Fyx into freed memory: 0xc0000005, BEX64, "faulting module unknown", and Fyx was gone with its widget and island.
 * A kept callback costs a few bytes; a hook is still taken away from Windows as soon as it is not wanted.
 */
const kept = new Map();
function keptCallback(name, make) {
    if (!kept.has(name)) {
        kept.set(name, make());
    }
    return kept.get(name);
}

/**
 * Installs the keyboard hook on this (Electron's main) thread, whose message loop delivers its calls. onKey gets
 * { vk, scan, down, injected } and returns true to take the key (it then reaches no app). Anything that fails inside
 * lets the key through: a key is never held by an error. False when it cannot be installed (the caller falls back).
 */
function keyboardHook(onKey) {
    const a = user32();
    if (!a?.SetWindowsHookExW || !kof) {
        return false;
    }
    if (kbHook) {
        return true;
    }
    try {
        kbOnKey = onKey;
        const cb = keptCallback('kb', () =>
            kof.register((code, w, l) => {
                try {
                    if (code >= 0 && kbHook && kbOnKey) {
                        const k = kof.decode(l, 'FYX_KBD');
                        const wParam = Number(w);
                        if (kbOnKey({ vk: k.vkCode, scan: k.scanCode, down: wParam === WM_KEYDOWN || wParam === WM_SYSKEYDOWN, injected: (k.flags & LLKHF_INJECTED) !== 0 })) {
                            return 1;
                        }
                    }
                } catch {
                    // Let it through.
                }
                return a.CallNextHookEx(0, code, w, l);
            }, kof.pointer('FYX_LLKB')),
        );
        const handle = a.SetWindowsHookExW(WH_KEYBOARD_LL, cb, a.GetModuleHandleW(null), 0);
        if (!handle) {
            return false;
        }
        kbHook = { handle, cb };
        hookCount.installed++;
        return true;
    } catch {
        return false;
    }
}

/** Takes the hook away (safe to call any number of times). */
function unhookKeyboard() {
    if (!kbHook) {
        return;
    }
    const { handle } = kbHook;
    kbHook = null;
    kbOnKey = null;
    hookCount.removed++;
    try {
        user32()?.UnhookWindowsHookEx(handle);
    } catch {
        // Gone with the process anyway.
    }
    // The callback itself is kept (keptCallback): freeing it here crashed Fyx (5 Dec, 0xc0000005 / BEX64 in no module)
    // when the bar closed from inside a key press, which returned into code that was already gone.
}

const keyboardHooked = () => !!kbHook;

const WH_MOUSE_LL = 14;
/** WM_LBUTTONDOWN, WM_RBUTTONDOWN, WM_MBUTTONDOWN, WM_XBUTTONDOWN: a press of any button. */
const PRESSES = new Set([0x201, 0x204, 0x207, 0x20b]);
/** The one mouse hook there may be: { handle, cb }. */
let msHook = null;

/**
 * Tells onPress(x, y) of every mouse-button press anywhere, in screen pixels, while the bar takes typing (0.8.41). It
 * only watches: every press and movement goes on unchanged, and anything failing inside lets it through.
 */
function mouseHook(onPress) {
    const a = user32();
    if (!a?.SetWindowsHookExW || !kof) {
        return false;
    }
    if (msHook) {
        return true;
    }
    try {
        msOnPress = onPress;
        const cb = keptCallback('mouse', () =>
            kof.register((code, w, l) => {
                try {
                    if (code >= 0 && msHook && msOnPress && PRESSES.has(Number(w))) {
                        const p = kof.decode(l, 'FYX_MOUSE');
                        msOnPress(p.x, p.y);
                    }
                } catch {
                    // Only watching.
                }
                return a.CallNextHookEx(0, code, w, l);
            }, kof.pointer('FYX_LLKB')),
        );
        const handle = a.SetWindowsHookExW(WH_MOUSE_LL, cb, a.GetModuleHandleW(null), 0);
        if (!handle) {
            return false;
        }
        msHook = { handle, cb };
        hookCount.mouseInstalled++;
        return true;
    } catch {
        return false;
    }
}

/** Takes the mouse hook away (safe to call any number of times). */
function unhookMouse() {
    if (!msHook) {
        return;
    }
    const { handle } = msHook;
    msHook = null;
    msOnPress = null;
    hookCount.mouseRemoved++;
    try {
        user32()?.UnhookWindowsHookEx(handle);
    } catch {
        // Gone with the process anyway.
    }
    // The callback is kept (keptCallback): a press that closes the bar runs inside it.
}

/** Whether a point in screen pixels is on a window (its whole rectangle, as Windows has it). */
function pointIn(win, x, y) {
    const a = user32();
    if (!a || !win || win.isDestroyed()) {
        return false;
    }
    const r = {};
    if (!a.GetWindowRect(handleOf(win), r)) {
        return false;
    }
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
}

const EVENT_SYSTEM_FOREGROUND = 3;
// Called on this thread from its message loop, and never for Fyx's own windows.
const WINEVENT_OUTOFCONTEXT = 0;
const WINEVENT_SKIPOWNPROCESS = 2;
/** The one foreground watch there may be: { handle, cb }. */
let fgWatch = null;
/** The last few windows Windows reported coming to the front, and when (handles and times only), for the acceptance test. */
const frontSeen = [];

/**
 * Tells onFront(hwnd) each time another app's window comes to the front: an event from Windows, not a timer. One at a
 * time; false when it cannot be set (the caller then relies on the mouse watch and on hide()).
 */
function watchForeground(onFront) {
    const a = user32();
    if (!a?.SetWinEventHook || !kof) {
        return false;
    }
    if (fgWatch) {
        return true;
    }
    try {
        fgOnFront = onFront;
        const cb = keptCallback('front', () =>
            kof.register((_hook, event, hwnd) => {
                try {
                    if (event === EVENT_SYSTEM_FOREGROUND && fgWatch && fgOnFront) {
                        frontSeen.push({ at: Date.now(), hwnd: Number(hwnd) });
                        frontSeen.splice(0, Math.max(0, frontSeen.length - 20));
                        fgOnFront(Number(hwnd));
                    }
                } catch {
                    // Nothing to undo.
                }
            }, kof.pointer('FYX_WINEVENT')),
        );
        const handle = a.SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, 0, cb, 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS);
        if (!handle) {
            return false;
        }
        fgWatch = { handle, cb };
        return true;
    } catch {
        return false;
    }
}

/** Ends the foreground watch (safe to call any number of times). */
function unwatchForeground() {
    if (!fgWatch) {
        return;
    }
    const { handle } = fgWatch;
    fgWatch = null;
    fgOnFront = null;
    try {
        user32()?.UnhookWinEvent(handle);
    } catch {
        // Gone with the process anyway.
    }
    // The callback is kept (keptCallback): a foreground event already queued may still arrive after the unhook.
}
/** Who hears the foreground watch now. */
let fgOnFront = null;

/** Which of Ctrl, Alt, Shift and the Windows key are down now. */
function modifiers() {
    const a = user32();
    const down = (k) => !!a && (a.GetAsyncKeyState(k) & 0x8000) !== 0;
    return { ctrl: down(0x11), alt: down(0x12), shift: down(0x10), win: down(0x5b) || down(0x5c) };
}

/** The keyboard layout of the app in front (its thread's), so a key types what it types there. */
function layoutOf(hwnd) {
    const a = user32();
    if (!a?.GetKeyboardLayout) {
        return 0;
    }
    try {
        const tid = hwnd ? a.GetWindowThreadProcessId(hwnd, [0]) : 0;
        return a.GetKeyboardLayout(tid);
    } catch {
        return 0;
    }
}

/**
 * What a key types in a layout, worked out by Windows itself (ToUnicodeEx) with the Shift, Ctrl, Alt and Caps Lock state
 * of the moment, without changing the keyboard's own state (flag 4): { text } or, for a dead key, { dead }.
 */
function keyText(vk, scan, hkl) {
    const a = user32();
    if (!a?.ToUnicodeEx) {
        return { text: '' };
    }
    const state = new Uint8Array(256);
    for (const k of [0x10, 0xa0, 0xa1, 0x11, 0xa2, 0xa3, 0x12, 0xa4, 0xa5]) {
        if ((a.GetAsyncKeyState(k) & 0x8000) !== 0) {
            state[k] = 0x80;
        }
    }
    if ((a.GetKeyState(0x14) & 1) !== 0) {
        state[0x14] = 0x01;
    }
    const buf = new Uint16Array(8);
    const n = a.ToUnicodeEx(vk, scan, state, buf, 8, 0x4, hkl);
    if (n < 0) {
        return { dead: String.fromCharCode(buf[0]) };
    }
    return { text: n > 0 ? String.fromCharCode(...buf.slice(0, n)) : '' };
}

module.exports = { restartOnCrash, fullscreenApp, screenColors, displayAffinity, remoteSession,keyboardHook, unhookKeyboard, keyboardHooked, mouseHook, unhookMouse, mouseHooked: () => !!msHook, pointIn, hookCounts: () => ({ ...hookCount }), watchForeground, unwatchForeground, frontEvents: () => frontSeen.slice(), foregroundWatched: () => !!fgWatch, modifiers, layoutOf, keyText, mediaKey, ctrlKey, taskbarHeight, isShell, frontTitle, isAbove, keepUnder, available: () => !!user32(), handleOf, desktopWindow, offTaskbar, pin, pinned, toBack, lift, letKeyboard, giveKeyboard, pressable, keepPressable, appsShowing, foreground, frontRect, depth, className, desktopIcons, mouseDown, bringToFront, appWindows, focusWindow };
