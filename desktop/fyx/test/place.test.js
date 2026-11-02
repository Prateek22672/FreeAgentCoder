'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EDGE, iconsUnder, bestSpot, firstPlace, snap, settle, keepOnScreen } = require('../lib/place');

const area = { x: 0, y: 0, width: 1280, height: 672 };
const cell = { width: 76, height: 100 };
const m = { width: 340, height: 404 };
const s = { width: 300, height: 256 };
const mini = { width: 256, height: 68 };
const sizes = [['m', m], ['s', s], ['mini', mini]];
/** Columns of icons from the left, the way Windows fills a desktop. */
const columns = (n, rows = 6) => Array.from({ length: n * rows }, (_, i) => ({ x: Math.floor(i / rows) * cell.width, y: (i % rows) * cell.height }));

test('counts only the icons it would really sit on', () => {
    assert.equal(iconsUnder({ x: 0, y: 0, width: 100, height: 100 }, columns(2), cell), 2);
    assert.equal(iconsUnder({ x: 500, y: 0, width: 100, height: 100 }, columns(2), cell), 0);
});

test('an ordinary desktop: top right, the size asked for, nothing covered', () => {
    const place = firstPlace(area, sizes, columns(2), cell);
    assert.equal(place.size, 'm');
    assert.equal(place.under, 0);
    assert.equal(place.x, area.width - m.width - EDGE);
    assert.equal(place.y, EDGE);
});

test('icons at the top right: it finds the clear place instead', () => {
    const icons = [...columns(2), { x: 1200, y: 0 }, { x: 1200, y: 100 }];
    const place = firstPlace(area, sizes, icons, cell);
    assert.equal(place.under, 0);
    assert.equal(iconsUnder({ x: place.x, y: place.y, ...m }, icons, cell), 0);
});

test('a crowded desktop: a smaller size that fits', () => {
    // Full except for a space too small for the medium one, in the bottom right corner.
    const icons = [];
    for (let col = 0; col < 17; col++) {
        for (let row = 0; row < 7; row++) {
            if (!(col >= 12 && row >= 4)) {
                icons.push({ x: col * cell.width, y: row * cell.height });
            }
        }
    }
    const place = firstPlace(area, sizes, icons, cell);
    assert.notEqual(place.size, 'm');
    assert.equal(place.under, 0);
});

test('a desktop full of icons: the smallest size, covering the fewest', () => {
    const icons = [];
    for (let col = 0; col < 17; col++) {
        for (let row = 0; row < 7; row++) {
            icons.push({ x: col * cell.width, y: row * cell.height });
        }
    }
    const place = firstPlace(area, sizes, icons, cell);
    assert.equal(place.size, 'mini');
    assert.ok(place.under > 0);
    assert.ok(place.under <= iconsUnder({ x: 0, y: 0, ...mini }, icons, cell));
});

test('no icons at all, or hidden: top right', () => {
    assert.deepEqual(bestSpot(area, m, [], cell), { x: area.width - m.width - EDGE, y: EDGE, under: 0 });
});

test('let go, it lines up with the grid and stays on the screen', () => {
    const left = snap({ x: 95, y: 118, ...m }, area, cell);
    assert.equal((left.x - EDGE) % cell.width, 0);
    assert.equal((left.y - EDGE) % cell.height, 0);
    // Near the right or bottom edge it goes flush with it.
    assert.equal(snap({ x: 925, y: 50, ...m }, area, cell).x, area.width - m.width - EDGE);
    assert.equal(snap({ x: 300, y: 250, ...m }, area, cell).y, area.height - m.height - EDGE);
    // Dragged off the screen it comes back.
    assert.equal(snap({ x: -400, y: -300, ...m }, area, cell).x, EDGE);
    assert.equal(snap({ x: 4000, y: 5000, ...m }, area, cell).y, area.height - m.height - EDGE);
});

test('let go on icons: a clear spot close by, or left where the person put it', () => {
    const near = settle({ x: 100, y: 20, ...m }, area, columns(2), cell);
    assert.equal(iconsUnder({ ...near, ...m }, columns(2), cell), 0);
    assert.ok(near.x <= 260);
    // Everything nearby is full: the person's choice stands.
    const full = [];
    for (let col = 0; col < 17; col++) {
        for (let row = 0; row < 7; row++) {
            full.push({ x: col * cell.width, y: row * cell.height });
        }
    }
    const stays = settle({ x: 400, y: 100, ...m }, area, full, cell);
    assert.deepEqual(stays, snap({ x: 400, y: 100, ...m }, area, cell));
});

test('a place saved on a bigger screen comes back onto a smaller one', () => {
    assert.deepEqual(keepOnScreen({ x: 1800, y: 900 }, m, area), { x: area.width - m.width, y: area.height - m.height });
    assert.deepEqual(keepOnScreen({ x: 200, y: 100 }, m, area), { x: 200, y: 100 });
});
