'use strict';

/**
 * The widget's place on Windows: on the desktop, behind every app, the way Rainmeter's "On desktop" skins sit. Its
 * owner becomes the desktop window (the one holding the icons), so pushed to the back it stays just above the
 * wallpaper instead of going under it. When the desktop itself is in front (everything minimised, or Win+D, which
 * raises the desktop over the apps), the widget is lifted on top so it stays in view; when an app comes back, it goes
 * behind again. Electron has no such window level, so these few Windows calls go through koffi.
 */

const GWLP_HWNDPARENT = -8;
const HWND_TOPMOST = -1;
const HWND_NOTOPMOST = -2;
const HWND_BOTTOM = 1;
const GW_HWNDNEXT = 2;
// SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER
const KEEP = 0x1 | 0x2 | 0x10 | 0x200;

let api;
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
        const lib = koffi.load('user32.dll');
        koffi.struct('FYX_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
        api = {
            GetWindowRect: lib.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ FYX_RECT *rect)'),
            FindWindowExW: lib.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)'),
            SetWindowLongPtrW: lib.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)'),
            SetWindowPos: lib.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
            GetForegroundWindow: lib.func('intptr_t __stdcall GetForegroundWindow()'),
            GetClassNameW: lib.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ void *name, int max)'),
            GetTopWindow: lib.func('intptr_t __stdcall GetTopWindow(intptr_t hwnd)'),
            GetWindow: lib.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
        };
    } catch {
        // Not on this computer: the widget is an ordinary window.
    }
    return api;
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

/** Behind every app, just above the wallpaper. */
function toBack(hwnd) {
    const a = user32();
    if (a) {
        a.SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, KEEP);
        a.SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, KEEP);
    }
}

/** Over everything, while the desktop is what the person is looking at. */
function toFront(hwnd) {
    user32()?.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, KEEP);
}

/** Owned by the desktop, then sent behind the apps. True when it worked. */
function pin(hwnd) {
    const a = user32();
    const desktop = desktopWindow();
    if (!a || !desktop || !hwnd) {
        return false;
    }
    a.SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, desktop);
    toBack(hwnd);
    return true;
}

/** The window in front and its kind: the desktop itself, or anything else. */
function foreground() {
    const a = user32();
    if (!a) {
        return null;
    }
    const hwnd = a.GetForegroundWindow();
    const cls = className(hwnd);
    return { hwnd, cls, desktop: cls === 'Progman' || cls === 'WorkerW' };
}

/** The window in front, in screen pixels, and whether it is the desktop itself. */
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

module.exports = { available: () => !!user32(), handleOf, desktopWindow, pin, toBack, toFront, foreground, frontRect, depth, className };
