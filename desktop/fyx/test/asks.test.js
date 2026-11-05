'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { signAsk, takeAsks } = require('../lib/inbox');

const SECRET = 'a'.repeat(64);
const NOW = 1_800_000_000_000;

function folder() {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-asks-'));
}

/** Writes an ask the way VS Code's box does (freeagentcoder/src/fyx/inbox.ts sendAsk). */
function write(dir, over = {}, secret = SECRET) {
    const a = { text: 'add a to-do: call the bank', window: 'w-1', at: NOW, nonce: crypto.randomBytes(16).toString('hex'), ...over };
    const sig = over.sig ?? signAsk(a, secret);
    fs.writeFileSync(path.join(dir, `${a.nonce}.json`), JSON.stringify({ ...a, sig }));
    return a;
}

test('a genuine ask from VS Code is taken once, and its file removed', () => {
    const dir = folder();
    const a = write(dir);
    const seen = new Set();
    assert.deepEqual(takeAsks(dir, SECRET, NOW, seen).map((x) => x.text), [a.text]);
    assert.deepEqual(fs.readdirSync(dir), []);
    assert.deepEqual(takeAsks(dir, SECRET, NOW, seen), []);
});

test('signed with another secret, changed after signing, or unsigned: refused', () => {
    const dir = folder();
    write(dir, {}, 'b'.repeat(64));
    const a = write(dir);
    const file = path.join(dir, `${a.nonce}.json`);
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), text: 'delete everything' }));
    write(dir, { sig: '' });
    assert.deepEqual(takeAsks(dir, SECRET, NOW), []);
});

test('too old, from the future, empty, too long or a replayed nonce: refused', () => {
    const dir = folder();
    write(dir, { at: NOW - 3 * 60 * 1000 });
    write(dir, { at: NOW + 60 * 1000 });
    write(dir, { text: '   ' });
    write(dir, { text: 'x'.repeat(2001) });
    const again = write(dir);
    assert.deepEqual(takeAsks(dir, SECRET, NOW, new Set([again.nonce])), []);
});

test('a half-written file (still .tmp) is left for next time, and no folder is fine', () => {
    const dir = folder();
    fs.writeFileSync(path.join(dir, 'abc.json.tmp'), '{"te');
    assert.deepEqual(takeAsks(dir, SECRET, NOW), []);
    assert.deepEqual(fs.readdirSync(dir), ['abc.json.tmp']);
    assert.deepEqual(takeAsks(path.join(dir, 'none'), SECRET, NOW), []);
});
