'use strict';

/**
 * Typing into Fyx's bar without taking the focus (0.8.41). While the bar is open in passive mode, a low-level keyboard
 * hook (lib/desk.js) shows each key here first: a key Fyx takes goes to the bar's own box and never reaches the app in
 * front; every other key goes on to that app untouched. The app keeps the Windows foreground the whole time.
 *
 * What passes, always: modifiers (so Windows' own key state stays right), anything with the Windows key, Alt shortcuts
 * (Alt+Tab, Alt+F4, menus), F1-F24, media and volume keys, Print Screen, Pause, the lock keys, IME keys,
 * Ctrl+Space and Ctrl+Alt+Space (Fyx's own shortcuts, which toggle the bar) and Ctrl shortcuts that are not text editing (Ctrl+T,
 * Ctrl+W belong to the app). What Fyx takes: characters (their text worked out by Windows' own layout, ToUnicodeEx, or
 * sent as themselves by the on-screen keyboard), Backspace, Delete, Enter, Escape, Tab, the arrows, Home, End, and
 * Ctrl+A, C, X, V, Z, Backspace, Delete, Left, Right, Enter.
 */

const VK = {
    BACK: 0x08, TAB: 0x09, RETURN: 0x0d, SHIFT: 0x10, CONTROL: 0x11, MENU: 0x12, PAUSE: 0x13, CAPITAL: 0x14, ESCAPE: 0x1b, SPACE: 0x20,
    END: 0x23, HOME: 0x24, LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28, SNAPSHOT: 0x2c, DELETE: 0x2e,
    A: 0x41, C: 0x43, V: 0x56, X: 0x58, Z: 0x5a, LWIN: 0x5b, RWIN: 0x5c, APPS: 0x5d, NUMLOCK: 0x90, SCROLL: 0x91,
    LSHIFT: 0xa0, RSHIFT: 0xa1, LCONTROL: 0xa2, RCONTROL: 0xa3, LMENU: 0xa4, RMENU: 0xa5, PROCESSKEY: 0xe5, PACKET: 0xe7,
};
const MODIFIERS = new Set([VK.SHIFT, VK.CONTROL, VK.MENU, VK.CAPITAL, VK.LWIN, VK.RWIN, VK.NUMLOCK, VK.SCROLL, VK.LSHIFT, VK.RSHIFT, VK.LCONTROL, VK.RCONTROL, VK.LMENU, VK.RMENU]);
const CTRL_EDITS = { [VK.A]: 'selectAll', [VK.C]: 'copy', [VK.X]: 'cut', [VK.V]: 'paste', [VK.Z]: 'undo', [VK.BACK]: 'wordBack', [VK.DELETE]: 'wordDelete', [VK.LEFT]: 'wordLeft', [VK.RIGHT]: 'wordRight', [VK.RETURN]: 'submitCtrl' };
const KEYS = { [VK.BACK]: 'backspace', [VK.DELETE]: 'delete', [VK.RETURN]: 'enter', [VK.ESCAPE]: 'escape', [VK.TAB]: 'tab', [VK.LEFT]: 'left', [VK.RIGHT]: 'right', [VK.UP]: 'up', [VK.DOWN]: 'down', [VK.HOME]: 'home', [VK.END]: 'end' };

/**
 * One key going down while the bar takes typing: { pass: true } (it goes on to the app, untouched), or { take: true,
 * edit } with what the box does: { type: 'text' } (the character, from the layout) or { type: 'key', key }.
 */
function routeKey({ vk, ctrl = false, alt = false, shift = false, win = false }) {
    if (MODIFIERS.has(vk) || win || vk === VK.APPS) {
        return { pass: true };
    }
    // Alt shortcuts are the app's and the system's; Ctrl+Alt is AltGr on many layouts and may type a character.
    if (alt && !ctrl) {
        return { pass: true };
    }
    if ((vk >= 0x70 && vk <= 0x87) || (vk >= 0xa6 && vk <= 0xb7) || [VK.SNAPSHOT, VK.PAUSE, VK.PROCESSKEY].includes(vk)) {
        return { pass: true };
    }
    // A character sent as itself (the on-screen keyboard, a tool typing text): the character is in the scan code.
    if (vk === VK.PACKET) {
        return { take: true, edit: { type: 'packet' } };
    }
    if (ctrl && alt && vk === VK.SPACE) {
        return { pass: true };
    }
    if (ctrl && !alt) {
        const key = CTRL_EDITS[vk];
        return key ? { take: true, edit: { type: 'key', key } } : { pass: true };
    }
    if (KEYS[vk]) {
        return { take: true, edit: { type: 'key', key: KEYS[vk], shift } };
    }
    return { take: true, edit: { type: 'text' } };
}

/** A dead key's mark, as the combining mark that goes after the letter it lands on. */
const COMBINING = { '´': '́', '`': '̀', '^': '̂', '¨': '̈', '~': '̃', 'ˇ': '̌', '¸': '̧', '˚': '̊', '˝': '̋' };

/** A dead key's mark and the next character, put together ("´" then "e" is "é"); not one character together, both. */
function combineDead(mark, text) {
    const combining = COMBINING[mark];
    if (!combining || !text || text === ' ') {
        return text === ' ' ? mark : `${mark}${text}`;
    }
    const joined = `${text}${combining}`.normalize('NFC');
    return [...joined].length === 1 ? joined : `${mark}${text}`;
}

/** The primary language of a keyboard layout (its low word): Chinese, Japanese and Korean use an input method. */
function usesInputMethod(hkl) {
    const lang = Number(BigInt.asUintN(16, BigInt(hkl || 0))) & 0x3ff;
    return lang === 0x04 || lang === 0x11 || lang === 0x12;
}

/**
 * A character sent as itself (VK_PACKET): one UTF-16 unit a key. The first half of a pair (an emoji) waits for its
 * second half. Returns { text } when there is something to type, or { wait } with the half to keep.
 */
function packetText(scan, high = 0) {
    const unit = Number(scan) & 0xffff;
    if (unit >= 0xd800 && unit <= 0xdbff) {
        return { wait: unit };
    }
    if (unit >= 0xdc00 && unit <= 0xdfff) {
        return { text: high ? String.fromCharCode(high, unit) : '' };
    }
    return { text: String.fromCharCode(unit) };
}

module.exports = { routeKey, combineDead, usesInputMethod, packetText, VK };
