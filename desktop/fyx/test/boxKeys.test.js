'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { boxKeyTable, editBox, plainChar } = require('../lib/boxKeys');

const type = (...keys) => keys.reduce((box, k) => editBox(box, k), { text: '', at: 0 });
const letters = (words) => [...words].map((ch) => ({ ch }));

test('it holds what typing needs, and nothing that belongs to the rest of the computer', () => {
    const names = boxKeyTable().map(([name]) => name);
    assert.equal(new Set(names).size, names.length);
    for (const name of ['A', 'Shift+A', 'Z', '1', 'Shift+1', 'Space', 'Return', 'Backspace', 'Left', 'Right', 'Control+V', '/', 'Shift+/']) {
        assert.ok(names.includes(name), name);
    }
    for (const name of ['Alt+Tab', 'Control+C', 'Super+D', 'Tab', 'Control+Alt+Space', 'Alt+F4', 'Control+Shift+Escape']) {
        assert.ok(!names.includes(name), name);
    }
});

test('a key is the letter on it', () => {
    assert.equal(plainChar(0x41), 'a');
    assert.equal(plainChar(0x41, true), 'A');
    assert.equal(plainChar(0x31), '1');
    assert.equal(plainChar(0x31, true), '!');
    assert.equal(plainChar(0xbf), '/');
    assert.equal(plainChar(0xbf, true), '?');
    assert.equal(plainChar(0x10), '');
});

test('typing, going back and carrying on', () => {
    assert.deepEqual(type(...letters('hi')), { text: 'hi', at: 2, all: false });
    assert.equal(type(...letters('hix'), { key: 'back' }).text, 'hi');
    assert.deepEqual(type(...letters('ac'), { key: 'left' }, { ch: 'b' }), { text: 'abc', at: 2, all: false });
    assert.equal(type(...letters('abc'), { key: 'home' }, { key: 'del' }).text, 'bc');
    assert.equal(type(...letters('abc'), { key: 'home' }, { key: 'end' }, { ch: 'd' }).text, 'abcd');
});

test('a word goes at once, and the start of the box stays the start', () => {
    assert.equal(type(...letters('open spotify'), { key: 'wordback' }).text, 'open ');
    assert.deepEqual(type({ key: 'back' }), { text: '', at: 0, all: false });
    assert.deepEqual(type({ key: 'left' }), { text: '', at: 0, all: false });
});

test('select all, then typing or deleting replaces it', () => {
    assert.equal(type(...letters('old'), { key: 'all' }, { ch: 'n' }).text, 'n');
    assert.equal(type(...letters('old'), { key: 'all' }, { key: 'back' }).text, '');
    assert.equal(type(...letters('old'), { key: 'all' }, { paste: 'new words' }).text, 'new words');
    assert.equal(type({ key: 'all' }).all, false, 'nothing to select');
});

test('paste goes where the caret is', () => {
    assert.deepEqual(type(...letters('ad'), { key: 'left' }, { paste: 'bc' }), { text: 'abcd', at: 3, all: false });
});
