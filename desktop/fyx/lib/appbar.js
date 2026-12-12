'use strict';

/**
 * The menu bar's Windows calls, through koffi: the AppBar API that makes a window a strip of the screen like the
 * taskbar (maximised windows then stop below it), and which app is in front. Kept apart from the bar's pages so they
 * stay plain. The one rule: whatever happens, the strip must never stay reserved after the bar is gone, so remove() is
 * safe to call any number of times and is called on turn-off, close and quit.
 */

const ABM_NEW = 0;
const ABM_REMOVE = 1;
const ABM_QUERYPOS = 2;
const ABM_SETPOS = 3;
const ABE_TOP = 1;
// What Windows tells the bar's callback message (wParam).
const ABN_POSCHANGED = 1;
const ABN_FULLSCREENAPP = 2;
const HWND_TOPMOST = -1;
// SWP_NOACTIVATE | SWP_SHOWWINDOW: placed and shown without taking the focus.
const SWP_NOACTIVATE = 0x10;
const SWP_SHOWWINDOW = 0x40;
const EVENT_SYSTEM_FOREGROUND = 3;
const WINEVENT_OUTOFCONTEXT = 0;
const WINEVENT_SKIPOWNPROCESS = 2;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const GWL_STYLE = -16;
// Caption, sizing border, border, minimise, maximise and system menu boxes: with any of them Windows will not make a
// window shorter than a title bar (measured: 60 px at 150%, against the 42 px the bar needs).
const FRAME_STYLES = 0x00C00000 | 0x00040000 | 0x00800000 | 0x00020000 | 0x00010000 | 0x00080000;
const WS_POPUP = 0x80000000;
const SWP_FRAMECHANGED = 0x20;
const SWP_NOMOVE = 0x2;
const SWP_NOSIZE = 0x1;
const SWP_NOZORDER = 0x4;

let api;
let kof;

function load() {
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
        const user = koffi.load('user32.dll');
        const kernel = koffi.load('kernel32.dll');
        const shell = koffi.load('shell32.dll');
        koffi.struct('FYX_ABRECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
        // APPBARDATA: koffi lays out the padding on 64-bit Windows the way the C header does.
        koffi.struct('FYX_APPBAR', { cbSize: 'uint32_t', hWnd: 'intptr_t', uCallbackMessage: 'uint32_t', uEdge: 'uint32_t', rc: 'FYX_ABRECT', lParam: 'intptr_t' });
        koffi.proto('void __stdcall FYX_MB_WINEVENT(intptr_t hook, uint32_t event, intptr_t hwnd, int32_t obj, int32_t child, uint32_t thread, uint32_t time)');
        api = {
            SHAppBarMessage: shell.func('uintptr_t __stdcall SHAppBarMessage(uint32_t msg, _Inout_ FYX_APPBAR *data)'),
            RegisterWindowMessageW: user.func('uint32_t __stdcall RegisterWindowMessageW(str16 name)'),
            GetWindowLongPtrW: user.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)'),
            SetWindowLongPtrW: user.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
            SetWindowPos: user.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
            GetWindowThreadProcessId: user.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32_t *pid)'),
            GetWindowTextLengthW: user.func('int __stdcall GetWindowTextLengthW(intptr_t hwnd)'),
            GetWindowTextW: user.func('int __stdcall GetWindowTextW(intptr_t hwnd, _Out_ void *text, int max)'),
            GetClassNameW: user.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ void *name, int max)'),
            SetWinEventHook: user.func('intptr_t __stdcall SetWinEventHook(uint32_t min, uint32_t max, intptr_t mod, FYX_MB_WINEVENT *fn, uint32_t pid, uint32_t tid, uint32_t flags)'),
            UnhookWinEvent: user.func('bool __stdcall UnhookWinEvent(intptr_t hook)'),
            OpenProcess: kernel.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
            CloseHandle: kernel.func('bool __stdcall CloseHandle(intptr_t handle)'),
            QueryFullProcessImageNameW: kernel.func('bool __stdcall QueryFullProcessImageNameW(intptr_t process, uint32_t flags, _Out_ void *name, _Inout_ uint32_t *size)'),
        };
    } catch {
        // Not on this computer: no strip, and the bar then simply floats over the top.
    }
    return api;
}

const available = () => !!load();

/** A window handle as a number, from Electron's getNativeWindowHandle(). */
function handleOf(win) {
    const b = win.getNativeWindowHandle();
    return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
}

const wide = (buf) => buf.toString('utf16le').replace(/\0.*$/s, '');

/**
 * A plain popup: no caption, no sizing border. Electron's frameless windows keep a sizing border, and with it Windows
 * will not make the window shorter than a title bar, so a 28 px bar came out about 40 px tall.
 */
function flatten(hwnd) {
    const a = load();
    if (!a || !hwnd) {
        return;
    }
    const style = Number(BigInt.asUintN(32, BigInt(a.GetWindowLongPtrW(hwnd, GWL_STYLE))));
    const wanted = ((style & ~FRAME_STYLES) | WS_POPUP) >>> 0;
    if (wanted !== style) {
        a.SetWindowLongPtrW(hwnd, GWL_STYLE, wanted | 0);
        a.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
    }
}

/** The words on a window (only to name apps that Windows hosts all in one program, like the Calculator). */
function titleOf(hwnd) {
    const a = load();
    if (!a || !hwnd) {
        return '';
    }
    const size = a.GetWindowTextLengthW(hwnd);
    if (!size) {
        return '';
    }
    const buf = Buffer.alloc((size + 1) * 2);
    a.GetWindowTextW(hwnd, buf, size + 1);
    return wide(buf);
}

function classOf(hwnd) {
    const a = load();
    if (!a || !hwnd) {
        return '';
    }
    const buf = Buffer.alloc(512);
    a.GetClassNameW(hwnd, buf, 256);
    return wide(buf);
}

/** The program file of the window's process, or '' when Windows will not say (an elevated app, for one). */
function exeOf(hwnd) {
    const a = load();
    if (!a || !hwnd) {
        return '';
    }
    const pid = [0];
    a.GetWindowThreadProcessId(hwnd, pid);
    if (!pid[0]) {
        return '';
    }
    const process_ = a.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid[0]);
    if (!process_) {
        return '';
    }
    try {
        const buf = Buffer.alloc(1040);
        const size = [520];
        return a.QueryFullProcessImageNameW(process_, 0, buf, size) ? wide(buf) : '';
    } finally {
        a.CloseHandle(process_);
    }
}

/** What is known about the window in front: { exe, title, cls }. Read once per change, never kept. */
const describe = (hwnd) => ({ exe: exeOf(hwnd), title: titleOf(hwnd), cls: classOf(hwnd) });

/**
 * Tells onFront(hwnd) each time another app's window comes to the front: an event from Windows, not a timer, and not
 * for Fyx's own windows (so opening a menu does not change the name). Returns a function that ends it.
 */
function watchFront(onFront) {
    const a = load();
    if (!a || !kof) {
        return () => undefined;
    }
    let handle = 0;
    frontTarget = onFront;
    try {
        // Made once and kept for the life of the app (5 Dec 2026): freeing it while a queued event could still call it
        // crashed Fyx into freed memory (0xc0000005, BEX64). Stopping only unhooks it from Windows.
        frontCb = frontCb || kof.register((_hook, event, hwnd) => {
            try {
                if (event === EVENT_SYSTEM_FOREGROUND && frontTarget) {
                    frontTarget(Number(hwnd));
                }
            } catch {
                // A name that fails to read is not worth a crash.
            }
        }, kof.pointer('FYX_MB_WINEVENT'));
        handle = a.SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, 0, frontCb, 0, 0, WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS);
    } catch {
        handle = 0;
    }
    if (!handle) {
        frontTarget = null;
        return () => undefined;
    }
    return () => {
        if (frontTarget === onFront) {
            frontTarget = null;
        }
        try {
            a.UnhookWinEvent(handle);
        } catch {
            // Gone with the process anyway.
        }
        handle = 0;
    };
}
/** The menu bar's foreground callback (kept, see watchFront) and who hears it now. */
let frontCb = null;
let frontTarget = null;

/**
 * Makes `win` a strip along the top of the primary display. `rectFor()` gives the strip wanted, in real pixels
 * ({ left, top, right, bottom }); `onFullscreen(on)` hears of a full-screen app starting or ending.
 * { set(), remove(), registered() }
 */
function createAppBar({ win, rectFor, onFullscreen = () => undefined, onPlaced = () => undefined, log = () => undefined }) {
    const a = load();
    let hwnd = 0;
    let up = false;
    let callbackMessage = 0;
    let createdMessage = 0;
    let settle = 0;

    const data = (rc) => ({ cbSize: kof.sizeof('FYX_APPBAR'), hWnd: hwnd, uCallbackMessage: callbackMessage, uEdge: ABE_TOP, rc: rc || { left: 0, top: 0, right: 0, bottom: 0 }, lParam: 0 });

    function register() {
        if (!a || !hwnd) {
            return false;
        }
        // Windows leaves an entry behind for a window that registered twice; take any old one away first.
        a.SHAppBarMessage(ABM_REMOVE, data());
        up = a.SHAppBarMessage(ABM_NEW, data()) !== 0;
        return up;
    }

    /** Asks for the strip, takes what Windows grants (it may be lower, under another bar), and puts the window on it. */
    function set() {
        if (!up || win.isDestroyed()) {
            return null;
        }
        const wanted = rectFor();
        const height = wanted.bottom - wanted.top;
        const d = data({ ...wanted });
        a.SHAppBarMessage(ABM_QUERYPOS, d);
        // QUERYPOS may move the top down; the strip is always the same height from wherever it starts.
        d.rc.bottom = d.rc.top + height;
        a.SHAppBarMessage(ABM_SETPOS, d);
        a.SetWindowPos(hwnd, HWND_TOPMOST, d.rc.left, d.rc.top, d.rc.right - d.rc.left, height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        // The strip was put on top of the other windows again: the island is raised above it once more (it must never be under the bar).
        try {
            onPlaced();
        } catch {
            // Raising the island is a courtesy: the strip stays either way.
        }
        return { ...d.rc };
    }

    /** Several messages arrive together when a bar elsewhere moves: one set() after they have all come. */
    const setSoon = () => {
        clearTimeout(settle);
        settle = setTimeout(() => {
            try {
                set();
            } catch (error) {
                log(`menu bar: strip not reset: ${error.message}`);
            }
        }, 60);
    };

    function start() {
        if (!a || up || win.isDestroyed()) {
            return false;
        }
        hwnd = handleOf(win);
        flatten(hwnd);
        callbackMessage = a.RegisterWindowMessageW('FyxMenuBarAppBar');
        // Explorer restarting forgets every bar; it says so with this message, and the bar registers again.
        createdMessage = a.RegisterWindowMessageW('TaskbarCreated');
        if (!register()) {
            return false;
        }
        win.hookWindowMessage(callbackMessage, (wParam, lParam) => {
            const note = wParam.readUInt32LE(0);
            if (note === ABN_POSCHANGED) {
                setSoon();
            } else if (note === ABN_FULLSCREENAPP) {
                onFullscreen(lParam.readUInt32LE(0) !== 0);
            }
        });
        win.hookWindowMessage(createdMessage, () => {
            log('menu bar: Explorer restarted, strip reserved again');
            if (register()) {
                setSoon();
            }
        });
        set();
        return true;
    }

    /** The strip is given back. Safe to repeat; called from turn-off, close and quit. */
    function remove() {
        clearTimeout(settle);
        if (!a || !hwnd) {
            up = false;
            return;
        }
        try {
            if (up) {
                a.SHAppBarMessage(ABM_REMOVE, data());
            }
        } catch (error) {
            log(`menu bar: strip not removed: ${error.message}`);
        }
        up = false;
        try {
            if (!win.isDestroyed()) {
                win.unhookWindowMessage(callbackMessage);
                win.unhookWindowMessage(createdMessage);
            }
        } catch {
            // The window is already gone, and its hooks with it.
        }
    }

    return { start, set, setSoon, remove, registered: () => up };
}

module.exports = { available, flatten, handleOf, describe, watchFront, createAppBar, titleOf, classOf, exeOf };
