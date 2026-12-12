'use strict';

// lib/menubar-sys.js: what the Control Centre knows about the computer and how it asks for changes. A FAKE system module stands in for
// lib/sysctl.js everywhere here, so nothing in this file can read or change Wi-Fi, Bluetooth, dark mode or brightness on the real computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSys } = require('../lib/menubar-sys');

/** A fake lib/sysctl.js: answers from `state`, records every setter call in `calls`, and can be told to fail or stall. */
function fake(state = {}, opts = {}) {
    const calls = [];
    const gate = opts.gate || null;
    const sc = {
        getDark: async () => state.dark,
        getBrightness: async () => state.brightness,
        getRadio: async (kind) => state[kind],
        setDark: async (on) => (calls.push(['dark', on]), opts.fail ? false : (state.dark = on, true)),
        setRadio: async (kind, on) => (calls.push([kind, on]), opts.fail ? false : (state[kind] = on ? 'on' : 'off', true)),
        setBrightness: async (n) => {
            calls.push(['brightness', n]);
            if (gate) {
                await gate.wait();
            }
            return opts.fail ? false : (state.brightness = n, true);
        },
    };
    return { sc, calls, state };
}

test('before any read, nothing is known and nothing has been asked of the computer', () => {
    const { sc, calls } = fake({ dark: true });
    const sys = createSys({ load: () => sc });
    assert.equal(sys.values().read, false);
    assert.equal(sys.values().dark, null);
    assert.equal(calls.length, 0);
});

test('one read fills every value, and says so only when something differs from before', async () => {
    const { sc } = fake({ dark: true, brightness: 61.4, wifi: 'on', bluetooth: 'off' });
    let told = 0;
    const sys = createSys({ load: () => sc, onChange: () => (told += 1) });
    await sys.refresh();
    assert.deepEqual(sys.values(), { read: true, dark: true, brightness: 61, wifi: 'on', bluetooth: 'off' });
    assert.equal(told, 1);
    await sys.refresh();
    assert.equal(told, 1, 'the same answers are not news');
});

test('what the system cannot read stays null or none, so its module is not shown', async () => {
    const { sc } = fake({ dark: null, brightness: null, wifi: 'none', bluetooth: 'none' });
    const sys = createSys({ load: () => sc });
    await sys.refresh();
    assert.deepEqual(sys.values(), { read: true, dark: null, brightness: null, wifi: 'none', bluetooth: 'none' });
});

test('a system module that is missing, throws on load or throws on every call leaves a calm "nothing available"', async () => {
    for (const load of [() => null, () => { throw new Error('no such module'); }, () => ({ getDark: () => { throw new Error('boom'); }, getBrightness: async () => { throw new Error('boom'); }, getRadio: () => Promise.reject(new Error('boom')) })]) {
        const sys = createSys({ load });
        await sys.refresh();
        assert.deepEqual(sys.values(), { read: true, dark: null, brightness: null, wifi: 'none', bluetooth: 'none' });
        assert.equal(await sys.setDark(true), false);
        assert.equal(await sys.setRadio('wifi', false), false);
        assert.equal(await sys.setBrightness(50), false);
    }
});

test('a call that never answers is given up on, and does not hold the panel', async () => {
    const stuck = { getDark: () => new Promise(() => undefined), getBrightness: async () => 40, getRadio: async () => 'on' };
    const sys = createSys({ load: () => stuck, readMs: 30 });
    await sys.refresh();
    assert.equal(sys.values().dark, null);
    assert.equal(sys.values().brightness, 40);
});

test('in a picture or a test that must not touch the computer, the system module is never even loaded', async () => {
    let loaded = 0;
    const sys = createSys({ disabled: true, load: () => ((loaded += 1), fake({ dark: true }).sc) });
    await sys.refresh();
    assert.equal(loaded, 0);
    assert.equal(sys.available(), false);
    assert.equal(await sys.setDark(true), false);
});

test('a switch that worked is remembered, one that failed leaves the value as it was', async () => {
    const good = fake({ dark: false, wifi: 'on', bluetooth: 'on' });
    const sys = createSys({ load: () => good.sc });
    await sys.refresh();
    assert.equal(await sys.setRadio('wifi', false), true);
    assert.equal(sys.values().wifi, 'off');
    assert.equal(await sys.setDark(true), true);
    assert.equal(sys.values().dark, true);
    assert.deepEqual(good.calls, [['wifi', false], ['dark', true]]);

    const bad = fake({ dark: false, wifi: 'on', bluetooth: 'on' }, { fail: true });
    const sys2 = createSys({ load: () => bad.sc });
    await sys2.refresh();
    assert.equal(await sys2.setRadio('bluetooth', false), false);
    assert.equal(sys2.values().bluetooth, 'on');
    assert.equal(await sys2.setDark(true), false);
    assert.equal(sys2.values().dark, false);
});

test('only Wi-Fi and Bluetooth can be switched as radios, and switching Wi-Fi asks for the connection to be read again', async () => {
    const { sc, calls } = fake({ wifi: 'on', bluetooth: 'on' });
    let again = 0;
    const sys = createSys({ load: () => sc, onWifiSet: () => (again += 1) });
    assert.equal(await sys.setRadio('airplane', true), false);
    assert.equal(await sys.setRadio('wifi', true), true);
    assert.equal(await sys.setRadio('bluetooth', false), true);
    assert.equal(again, 1);
    assert.deepEqual(calls, [['wifi', true], ['bluetooth', false]]);
});

test('a read that comes back while a switch is being made does not undo it', async () => {
    let release;
    const hold = new Promise((r) => (release = r));
    const state = { wifi: 'on' };
    const sc = { getRadio: async () => state.wifi, setRadio: async () => (await hold, state.wifi = 'off', true) };
    const sys = createSys({ load: () => sc });
    await sys.refresh();
    const pending = sys.setRadio('wifi', false);
    await sys.refresh();
    assert.equal(sys.values().wifi, 'on', 'the old answer is not stored over the switch in flight');
    release();
    assert.equal(await pending, true);
    assert.equal(sys.values().wifi, 'off');
});

test('brightness: a drag that sends many values sets the first and then only the newest', async () => {
    let open;
    const gate = { wait: () => new Promise((r) => (open = r)) };
    const { sc, calls } = fake({ brightness: 50 }, { gate });
    const sys = createSys({ load: () => sc });
    const first = sys.setBrightness(10);
    // Four more arrive while the first is still being set.
    const rest = [sys.setBrightness(20), sys.setBrightness(30), sys.setBrightness(40), sys.setBrightness(75)];
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(calls, [['brightness', 10]]);
    open();
    await new Promise((r) => setTimeout(r, 5));
    open();
    await first;
    assert.deepEqual(await Promise.all(rest), [true, true, true, true]);
    assert.deepEqual(calls, [['brightness', 10], ['brightness', 75]], 'the values in between were folded away');
    assert.equal(sys.values().brightness, 75);
});

test('brightness only takes a whole number from 0 to 100', async () => {
    const { sc, calls } = fake({ brightness: 50 });
    const sys = createSys({ load: () => sc });
    for (const bad of [-1, 101, 5.5, NaN, Infinity, '', 'x', null, undefined]) {
        assert.equal(await sys.setBrightness(bad), false, String(bad));
    }
    assert.deepEqual(calls, []);
    assert.equal(await sys.setBrightness(0), true);
    assert.equal(await sys.setBrightness(100), true);
    assert.deepEqual(calls, [['brightness', 0], ['brightness', 100]]);
});
