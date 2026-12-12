'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { FLOOR, RAISE_FOR, barFromTries, createWakeGuard } = require('../lib/wakeGuard');

test('three tries set the bar just under the weakest, never under the floor', () => {
    assert.equal(barFromTries([0.9, 0.95, 0.92]), 0.77);
    // A quiet voice no longer drags the bar down to where everyday talk wakes Fyx.
    assert.equal(barFromTries([0.4, 0.5, 0.45]), FLOOR);
    assert.equal(barFromTries([1, 1, 1]), 0.85);
    assert.equal(barFromTries([]), null);
    assert.equal(barFromTries(['x', 0, 2]), null);
});

test('an old saved bar under the floor is lifted to it', () => {
    const guard = createWakeGuard();
    assert.equal(guard.bar(0.3), FLOOR);
    assert.equal(guard.bar(undefined), FLOOR);
    assert.equal(guard.bar(0.7), 0.7);
});

test('two empty wakes within five minutes raise the bar for a while', () => {
    let t = 1_000_000;
    const guard = createWakeGuard({ now: () => t });
    assert.equal(guard.empty(), false);
    t += 2 * 60_000;
    assert.equal(guard.empty(), true);
    assert.equal(guard.bar(0.7), 0.8);
    assert.ok(guard.raised());
    t += RAISE_FOR + 1;
    assert.equal(guard.bar(0.7), 0.7);
    assert.equal(guard.raised(), 0);
});

test('empty wakes far apart, or a real request between them, do not raise it', () => {
    let t = 1_000_000;
    const guard = createWakeGuard({ now: () => t });
    guard.empty();
    t += 6 * 60_000;
    assert.equal(guard.empty(), false);
    guard.used();
    t += 60_000;
    assert.equal(guard.empty(), false);
    assert.equal(guard.bar(0.7), 0.7);
});
