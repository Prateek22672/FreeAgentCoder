'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore, cleanKey, CAP } = require('../lib/dismissed');

function memory(initial) {
    const disk = { value: initial, writes: 0 };
    return {
        disk,
        io: { read: () => disk.value, write: (f, v) => { disk.value = JSON.parse(JSON.stringify(v)); disk.writes += 1; }, now: () => 1000 },
    };
}

test('a dismissed key stays dismissed and is written once', () => {
    const m = memory();
    const s = createStore('d.json', m.io);
    assert.equal(s.isDismissed('mail:abc'), false);
    assert.equal(s.dismiss('mail:abc'), true);
    assert.equal(s.dismiss('mail:abc'), false);
    assert.equal(s.isDismissed('mail:abc'), true);
    assert.equal(m.disk.writes, 1);
});

test('it survives a restart: a new store reads the same file', () => {
    const m = memory();
    createStore('d.json', m.io).dismiss('moment:42');
    assert.equal(createStore('d.json', m.io).isDismissed('moment:42'), true);
});

test('empty, odd or very long keys are refused', () => {
    const s = createStore('d.json', memory().io);
    assert.equal(s.dismiss(''), false);
    assert.equal(s.dismiss(null), false);
    assert.equal(s.dismiss('has space'), false);
    assert.equal(s.dismiss('<script>'), false);
    assert.equal(cleanKey('a'.repeat(300)).length, 0);
});

test('only the newest ones are kept', () => {
    const s = createStore('d.json', memory().io);
    for (let i = 0; i < CAP + 20; i += 1) {
        s.dismiss(`k:${i}`);
    }
    assert.equal(s.keys().length, CAP);
    assert.equal(s.isDismissed('k:0'), false);
    assert.equal(s.isDismissed(`k:${CAP + 19}`), true);
});

test('undo takes a key back', () => {
    const s = createStore('d.json', memory().io);
    s.dismiss('mail:1');
    assert.equal(s.undo('mail:1'), true);
    assert.equal(s.isDismissed('mail:1'), false);
    assert.equal(s.undo('mail:1'), false);
});

test('a damaged file is treated as empty', () => {
    const s = createStore('d.json', memory({ items: 'nope' }).io);
    assert.equal(s.keys().length, 0);
    const t = createStore('d.json', memory({ items: [null, { k: 5 }, { k: 'ok:1', at: 3 }] }).io);
    assert.deepEqual(t.keys(), ['ok:1']);
});
