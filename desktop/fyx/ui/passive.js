'use strict';

/**
 * The bar's box while typing reaches it without the focus (0.8.41, lib/passive.js): the text, where the cursor is, and
 * whether everything is selected, changed one key at a time. The page shows it in the existing box (#ask) and a cursor
 * of its own, since a box in a window without the focus draws none. Kept apart from the page so it is tested as it is.
 */

const PASSIVE_MAX = 2000;

/** One character back from `at`, an emoji's two halves counted as one. */
function charBack(text, at) {
    const low = text.charCodeAt(at - 1);
    const high = text.charCodeAt(at - 2);
    return at >= 2 && low >= 0xdc00 && low <= 0xdfff && high >= 0xd800 && high <= 0xdbff ? at - 2 : Math.max(0, at - 1);
}

/** One character forward from `at`, an emoji's two halves counted as one. */
function charForward(text, at) {
    const high = text.charCodeAt(at);
    const low = text.charCodeAt(at + 1);
    return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff ? at + 2 : Math.min(text.length, at + 1);
}

/** A word boundary going back from `at`: past spaces, then past the word. */
function wordStart(text, at) {
    let i = at;
    while (i > 0 && /\s/.test(text[i - 1])) {
        i--;
    }
    while (i > 0 && !/\s/.test(text[i - 1])) {
        i--;
    }
    return i;
}

/** A word boundary going forward from `at`. */
function wordEnd(text, at) {
    let i = at;
    while (i < text.length && /\s/.test(text[i])) {
        i++;
    }
    while (i < text.length && !/\s/.test(text[i])) {
        i++;
    }
    return i;
}

/**
 * One edit on { text, caret, all, undo }: returns the new state, and `effect` for what the page does beyond the text
 * ('submit', 'submitCtrl', 'copy', 'cut'), with `copied` for those two.
 */
function applyEdit(s, edit) {
    const text = s.text || '';
    const caret = Math.min(Math.max(s.caret ?? text.length, 0), text.length);
    const remember = (next) => ({ ...next, undo: [...(s.undo || []), { text, caret }].slice(-30) });
    const replaceAll = (insert) => remember({ text: insert.slice(0, PASSIVE_MAX), caret: Math.min(insert.length, PASSIVE_MAX), all: false });
    if (edit.type === 'text') {
        const add = String(edit.text || '');
        if (!add) {
            return { ...s };
        }
        if (s.all) {
            return replaceAll(add);
        }
        const next = (text.slice(0, caret) + add + text.slice(caret)).slice(0, PASSIVE_MAX);
        return remember({ text: next, caret: Math.min(caret + add.length, next.length), all: false });
    }
    switch (edit.key) {
        case 'backspace':
            if (s.all) {
                return replaceAll('');
            }
            if (!caret) {
                return { ...s };
            }
            return remember({ text: text.slice(0, charBack(text, caret)) + text.slice(caret), caret: charBack(text, caret), all: false });
        case 'delete':
            if (s.all) {
                return replaceAll('');
            }
            return caret < text.length ? remember({ text: text.slice(0, caret) + text.slice(charForward(text, caret)), caret, all: false }) : { ...s };
        case 'wordBack': {
            if (s.all) {
                return replaceAll('');
            }
            const from = wordStart(text, caret);
            return remember({ text: text.slice(0, from) + text.slice(caret), caret: from, all: false });
        }
        case 'wordDelete': {
            const to = wordEnd(text, caret);
            return remember({ text: text.slice(0, caret) + text.slice(to), caret, all: false });
        }
        case 'left':
            return { ...s, caret: s.all ? 0 : charBack(text, caret), all: false };
        case 'right':
            return { ...s, caret: s.all ? text.length : charForward(text, caret), all: false };
        case 'wordLeft':
            return { ...s, caret: wordStart(text, caret), all: false };
        case 'wordRight':
            return { ...s, caret: wordEnd(text, caret), all: false };
        case 'home':
        case 'up':
            return { ...s, caret: 0, all: false };
        case 'end':
        case 'down':
            return { ...s, caret: text.length, all: false };
        case 'selectAll':
            return { ...s, all: text.length > 0 };
        case 'undo': {
            const last = (s.undo || []).slice(-1)[0];
            return last ? { text: last.text, caret: last.caret, all: false, undo: s.undo.slice(0, -1) } : { ...s };
        }
        case 'copy':
            return { ...s, effect: 'copy', copied: s.all ? text : '' };
        case 'cut':
            return s.all ? { ...replaceAll(''), effect: 'cut', copied: text } : { ...s };
        case 'enter':
            return { ...s, effect: 'submit' };
        case 'submitCtrl':
            return { ...s, effect: 'submitCtrl' };
        default:
            // Tab and anything else: taken, so it does not reach the app, and nothing changes here.
            return { ...s };
    }
}

if (typeof module === 'object' && module.exports) {
    module.exports = { applyEdit, wordStart, wordEnd, charBack, charForward, PASSIVE_MAX };
}
