'use strict';

/**
 * The widget's place on Windows: on the desktop, behind every app, the way Rainmeter's "On desktop" skins sit. Its
 * owner becomes the desktop window (the one holding the icons), so it stays just above the wallpaper, and Windows
 * itself brings it along when the desktop is shown (Win+D). A click must not raise it over an app, so it refuses to
 * change its place in the stack unless Windows is showing the desktop. Nothing here polls or guesses: it was once lifted
 * to "always on top" on a guess, and a wrong guess left it floating over the apps. Electron has no such window level,
 * so these few Windows calls go through koffi.
 */

const GWLP_HWNDPARENT = -8;
const HWND_NOTOPMOST = -2;
const HWND_BOTTOM = 1;
const GW_HWNDNEXT = 2;
// SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER
const KEEP = 0x1 | 0x2 | 0x10 | 0x200;
const SWP_NOZORDER = 0x4;
const WM_WINDOWPOSCHANGING = 0x46;
const VK_LBUTTON = 1;
const VK_RBUTTON = 2;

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
        const kernel = koffi.load('kernel32.dll');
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
            GetAsyncKeyState: lib.func('short __stdcall GetAsyncKeyState(int key)'),
            IsWindowVisible: lib.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
            GetWindowThreadProcessId: lib.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32_t *pid)'),
            SendMessageTimeoutW: lib.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l, uint32_t flags, uint32_t ms, _Out_ uintptr_t *result)'),
            readMemory: kernel.func('void __stdcall RtlMoveMemory(_Out_ void *dest, intptr_t src, size_t n)'),
            writeMemory: kernel.func('RtlMoveMemory', 'void', ['intptr_t', 'void *', 'size_t']),
            OpenProcess: kernel.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
            CloseHandle: kernel.func('bool __stdcall CloseHandle(intptr_t handle)'),
            VirtualAllocEx: kernel.func('intptr_t __stdcall VirtualAllocEx(intptr_t process, intptr_t at, size_t size, uint32_t type, uint32_t protect)'),
            VirtualFreeEx: kernel.func('bool __stdcall VirtualFreeEx(intptr_t process, intptr_t at, size_t size, uint32_t type)'),
            ReadProcessMemory: kernel.func('bool __stdcall ReadProcessMemory(intptr_t process, intptr_t at, _Out_ void *into, size_t size, _Out_ size_t *read)'),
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

const isDesktopClass = (cls) => cls === 'Progman' || cls === 'WorkerW';

/**
 * Asked to move in the stack: it stays put, so a click or being focused never raises it over an app (it can still be
 * typed into). Only Windows showing the desktop moves it, with the mouse button up: then it comes along with the desktop.
 */
function holdPlace(lParam) {
    const a = user32();
    const at = Number(lParam.readBigInt64LE(0));
    const pos = Buffer.alloc(40);
    a.readMemory(pos, at, 40);
    const flags = pos.readUInt32LE(32);
    if (flags & SWP_NOZORDER) {
        return;
    }
    const showing = isDesktopClass(className(a.GetForegroundWindow())) && !(a.GetAsyncKeyState(VK_LBUTTON) & 0x8000);
    if (!showing) {
        pos.writeUInt32LE((flags | SWP_NOZORDER) >>> 0, 32);
        a.writeMemory(at, pos, 40);
    }
}

/** Owned by the desktop and behind the apps, before it is ever shown. True when it worked. */
function pin(win) {
    const a = user32();
    const desktop = desktopWindow();
    if (!a || !desktop) {
        return false;
    }
    const hwnd = handleOf(win);
    a.SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, desktop);
    toBack(hwnd);
    win.hookWindowMessage(WM_WINDOWPOSCHANGING, (_w, l) => holdPlace(l));
    return true;
}

/** A mouse button is held down (for closing a menu with a click elsewhere, without taking the keyboard). */
function mouseDown() {
    const a = user32();
    return !!a && (!!(a.GetAsyncKeyState(VK_LBUTTON) & 0x8000) || !!(a.GetAsyncKeyState(VK_RBUTTON) & 0x8000));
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
        for (let i = 0; i < count; i++) {
            if (ask(0x1010, i, remote) > 0 && a.ReadProcessMemory(process, remote, point, 8, [0])) {
                icons.push({ x: point.readInt32LE(0) + origin.left, y: point.readInt32LE(4) + origin.top });
            }
        }
        a.VirtualFreeEx(process, remote, 0, 0x8000);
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

module.exports = { available: () => !!user32(), handleOf, desktopWindow, pin, toBack, foreground, frontRect, depth, className, desktopIcons, mouseDown };
