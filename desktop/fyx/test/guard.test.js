'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createGuard, placeOf } = require('../lib/guard');

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fyx-guard-'));

test('a place in Fyx code is kept short, and anything else is "other" (never a path or words someone typed)', () => {
    assert.equal(placeOf('C:\\Users\\x\\AppData\\fyx\\resources\\app.asar\\main.js:4123'), 'main.js:4123');
    assert.equal(placeOf('/home/x/fyx/lib/media.js:52'), 'lib/media.js:52');
    assert.equal(placeOf('island-crash'), 'island-crash');
    assert.equal(placeOf('my secret plan for tomorrow'), 'other');
});

test('the guard keeps the last 200 events, of known kinds only, and writes them once for several at once', async () => {
    const file = path.join(home(), 'fyx-guard.json');
    let writes = 0;
    let t = 1_000;
    const guard = createGuard({ file, version: '0.8.60', now: () => t, write: (f, text) => (writes++, fs.writeFileSync(f, text)) });
    for (let i = 0; i < 205; i++) {
        guard.note('crash', `island:${i}`);
    }
    guard.note('made-up', 'x');
    assert.equal(guard.events().length, 200);
    assert.equal(guard.events()[0].where, 'island:5');
    guard.flush();
    assert.equal(writes, 1);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.product, 'fyx');
    assert.equal(saved.version, '0.8.60');
    assert.equal(saved.events.length, 200);
    // A new start reads what was kept.
    assert.equal(createGuard({ file, version: '0.8.60' }).events().length, 200);
});

test('a burst is more than the allowed number within the window, counting this time', () => {
    let t = 0;
    const guard = createGuard({ file: path.join(home(), 'g.json'), version: '0', now: () => t });
    assert.equal(guard.burst('crash:island', 2, 600_000), false);
    t += 1000;
    assert.equal(guard.burst('crash:island', 2, 600_000), false);
    t += 1000;
    assert.equal(guard.burst('crash:island', 2, 600_000), true);
    // Ten minutes on, it is counted afresh.
    t += 700_000;
    assert.equal(guard.burst('crash:island', 2, 600_000), false);
});
