'use strict';

/**
 * The keys the box holds while it is up, so it can be typed in with the app in use keeping its focus. They are ordinary
 * shortcuts that Windows hands over and takes back when the box closes. Nothing is watched or kept, and it is no keyboard hook.
 */

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => [l, l.charCodeAt(0)]);
const DIGITS = [...'0123456789'].map((d) => [d, d.charCodeAt(0)]);
const PUNCTUATION = [[';', 0xba], ['=', 0xbb], [',', 0xbc], ['-', 0xbd], ['.', 0xbe], ['/', 0xbf], ['`', 0xc0], ['[', 0xdb], ['\\', 0xdc], [']', 0xdd], ["'", 0xde]];
const NUMPAD = [['num0', '0'], ['num1', '1'], ['num2', '2'], ['num3', '3'], ['num4', '4'], ['num5', '5'], ['num6', '6'], ['num7', '7'], ['num8', '8'], ['num9', '9'], ['numdec', '.'], ['numadd', '+'], ['numsub', '-'], ['nummult', '*'], ['numdiv', '/']];

/** What each shortcut means: a key to turn into a letter, a letter, an editing key, or paste. */
function boxKeyTable() {
    return [
        ...[...LETTERS, ...DIGITS, ...PUNCTUATION].flatMap(([name, vk]) => [[name, { vk, shift: false }], [`Shift+${name}`, { vk, shift: true }]]),
        ['Space', { ch: ' ' }],
        ['Shift+Space', { ch: ' ' }],
        ...NUMPAD.map(([name, ch]) => [name, { ch }]),
        ['Return', { key: 'enter' }],
        ['Backspace', { key: 'back' }],
        ['Control+Backspace', { key: 'wordback' }],
        ['Delete', { key: 'del' }],
        ['Left', { key: 'left' }],
        ['Right', { key: 'right' }],
        ['Home', { key: 'home' }],
        ['End', { key: 'end' }],
        ['Control+A', { key: 'all' }],
        ['Control+V', { paste: true }],
    ];
}

const SHIFTED = { 0x30: ')', 0x31: '!', 0x32: '@', 0x33: '#', 0x34: '$', 0x35: '%', 0x36: '^', 0x37: '&', 0x38: '*', 0x39: '(', 0xba: ':', 0xbb: '+', 0xbc: '<', 0xbd: '_', 0xbe: '>', 0xbf: '?', 0xc0: '~', 0xdb: '{', 0xdc: '|', 0xdd: '}', 0xde: '"' };
const PLAIN = { 0xba: ';', 0xbb: '=', 0xbc: ',', 0xbd: '-', 0xbe: '.', 0xbf: '/', 0xc0: '`', 0xdb: '[', 0xdc: '\\', 0xdd: ']', 0xde: "'" };

/** The letter on a key on an ordinary keyboard, for when Windows cannot say for this keyboard's layout. */
function plainChar(vk, shift = false) {
    if (vk >= 0x41 && vk <= 0x5a) {
        const letter = String.fromCharCode(vk);
        return shift ? letter : letter.toLowerCase();
    }
    if (shift) {
        return SHIFTED[vk] || '';
    }
    return vk >= 0x30 && vk <= 0x39 ? String.fromCharCode(vk) : PLAIN[vk] || '';
}

const { editBox } = require('../ui/hello-kit');

module.exports = { boxKeyTable, plainChar, editBox };
