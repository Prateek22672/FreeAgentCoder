'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { routeKey, combineDead, usesInputMethod, packetText, VK } = require('../lib/passive');
const { applyEdit, charBack, charForward } = require('../ui/passive');

test('keys the system and the app own always pass: modifiers, Windows key, Alt shortcuts, F-keys, media, IME', () => {
    for (const vk of [VK.SHIFT, VK.LCONTROL, VK.RMENU, VK.LWIN, VK.CAPITAL]) {
        assert.equal(routeKey({ vk }).pass, true, `modifier ${vk}`);
    }
    assert.equal(routeKey({ vk: 0x09, alt: true }).pass, true, 'Alt+Tab');
    assert.equal(routeKey({ vk: 0x73, alt: true }).pass, true, 'Alt+F4');
    assert.equal(routeKey({ vk: 0x44, win: true }).pass, true, 'Win+D');
    assert.equal(routeKey({ vk: 0x74 }).pass, true, 'F5');
    assert.equal(routeKey({ vk: 0xad }).pass, true, 'mute key');
    assert.equal(routeKey({ vk: VK.PROCESSKEY }).pass, true, 'IME');
    assert.equal(routeKey({ vk: VK.SPACE, ctrl: true, alt: true }).pass, true, "Fyx's own shortcut");
    assert.equal(routeKey({ vk: 0x54, ctrl: true }).pass, true, 'Ctrl+T is the app\'s');
});

test('characters and editing keys are taken for the box', () => {
    assert.deepEqual(routeKey({ vk: 0x41 }), { take: true, edit: { type: 'text' } });
    assert.deepEqual(routeKey({ vk: 0x41, shift: true }), { take: true, edit: { type: 'text' } });
    assert.equal(routeKey({ vk: VK.BACK }).edit.key, 'backspace');
    assert.equal(routeKey({ vk: VK.RETURN }).edit.key, 'enter');
    assert.equal(routeKey({ vk: VK.ESCAPE }).edit.key, 'escape');
    assert.equal(routeKey({ vk: VK.A, ctrl: true }).edit.key, 'selectAll');
    assert.equal(routeKey({ vk: VK.V, ctrl: true }).edit.key, 'paste');
    assert.equal(routeKey({ vk: VK.BACK, ctrl: true }).edit.key, 'wordBack');
    // AltGr (Ctrl+Alt) may type a character on European layouts.
    assert.deepEqual(routeKey({ vk: 0x45, ctrl: true, alt: true }), { take: true, edit: { type: 'text' } });
});

test('dead keys put together with the next letter; IME layouts are known', () => {
    assert.equal(combineDead('´', 'e'), 'é');
    assert.equal(combineDead('^', 'o'), 'ô');
    assert.equal(combineDead('´', ' '), '´');
    // No single character for it: both, as typed.
    assert.equal(combineDead('´', 'q'), '´q');
    assert.equal(usesInputMethod(0x04090409), false, 'US English');
    assert.equal(usesInputMethod(0x08040804), true, 'Chinese');
    assert.equal(usesInputMethod(0xe0010411), true, 'Japanese');
});

test('the box edits: typing, backspace, words, cursor, select all, undo, submit', () => {
    let s = { text: '', caret: 0 };
    for (const ch of 'hello world') {
        s = applyEdit(s, { type: 'text', text: ch });
    }
    assert.equal(s.text, 'hello world');
    s = applyEdit(s, { type: 'key', key: 'backspace' });
    assert.equal(s.text, 'hello worl');
    s = applyEdit(s, { type: 'key', key: 'wordBack' });
    assert.equal(s.text, 'hello ');
    s = applyEdit(s, { type: 'key', key: 'home' });
    s = applyEdit(s, { type: 'text', text: 'Oh ' });
    assert.equal(s.text, 'Oh hello ');
    assert.equal(s.caret, 3);
    s = applyEdit(s, { type: 'key', key: 'undo' });
    assert.equal(s.text, 'hello ');
    s = applyEdit(s, { type: 'key', key: 'selectAll' });
    const copied = applyEdit(s, { type: 'key', key: 'copy' });
    assert.equal(copied.effect, 'copy');
    assert.equal(copied.copied, 'hello ');
    s = applyEdit(s, { type: 'text', text: 'x' });
    assert.equal(s.text, 'x');
    assert.equal(applyEdit(s, { type: 'key', key: 'enter' }).effect, 'submit');
    assert.equal(applyEdit(s, { type: 'key', key: 'submitCtrl' }).effect, 'submitCtrl');
});

test('characters sent as themselves (on-screen keyboard) are taken, the two halves of an emoji joined', () => {
    assert.deepEqual(routeKey({ vk: VK.PACKET }), { take: true, edit: { type: 'packet' } });
    assert.deepEqual(packetText(0x61), { text: 'a' });
    const first = packetText(0xd83d);
    assert.deepEqual(first, { wait: 0xd83d });
    assert.equal(packetText(0xde00, first.wait).text, String.fromCodePoint(0x1f600));
    // A second half with no first: nothing typed.
    assert.equal(packetText(0xde00).text, '');
});

test('an emoji is one character for backspace, delete and the arrows', () => {
    const smile = String.fromCodePoint(0x1f600);
    const text = `a${smile}b`;
    assert.equal(charBack(text, 3), 1);
    assert.equal(charForward(text, 1), 3);
    let s = { text, caret: 3 };
    s = applyEdit(s, { type: 'key', key: 'backspace' });
    assert.equal(s.text, 'ab');
    s = applyEdit({ text, caret: 1 }, { type: 'key', key: 'delete' });
    assert.equal(s.text, 'ab');
    assert.equal(applyEdit({ text, caret: 4 }, { type: 'key', key: 'left' }).caret, 3);
    assert.equal(applyEdit({ text, caret: 3 }, { type: 'key', key: 'left' }).caret, 1);
    assert.equal(applyEdit({ text, caret: 1 }, { type: 'key', key: 'right' }).caret, 3);
});

test('the box never grows past its limit, pasted or typed', () => {
    const s = applyEdit({ text: '', caret: 0 }, { type: 'text', text: 'x'.repeat(2500) });
    assert.equal(s.text.length, 2000);
    assert.equal(s.caret, 2000);
});
