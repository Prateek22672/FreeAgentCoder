'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { pickContrast, pointsAround, contrast } = require('../lib/contrast');

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test('on a black title bar the island turns light, and on a white page dark (the owner, 28 Nov)', () => {
    const black = pickContrast(Array(8).fill([20, 20, 22]));
    assert.strictEqual(black.mode, 'dark');
    assert.ok(contrast(rgb(black.line), [20, 20, 22]) >= 7, black.line);
    const white = pickContrast(Array(8).fill([250, 250, 250]));
    assert.strictEqual(white.mode, 'light');
    assert.ok(contrast(rgb(white.line), [250, 250, 250]) >= 7, white.line);
});

test('on a strongly coloured bar it takes a strong colour of its own that still reads', () => {
    for (const bg of [[30, 90, 220], [20, 160, 70], [200, 40, 40], [250, 200, 20]]) {
        const pick = pickContrast(Array(8).fill(bg));
        assert.strictEqual(pick.mode, 'color', `${bg}`);
        assert.ok(contrast(rgb(pick.line), bg) >= 3, `${bg} -> ${pick.line}`);
    }
});

test('a few stray pixels (an icon, a cursor) do not swing it', () => {
    const pick = pickContrast([[18, 18, 20], [18, 18, 20], [18, 18, 20], [18, 18, 20], [18, 18, 20], [255, 255, 255], [250, 60, 60]]);
    assert.strictEqual(pick.mode, 'dark');
});

test('nothing to go on: no answer, so the look stays as it is', () => {
    assert.strictEqual(pickContrast([]), undefined);
    assert.strictEqual(pickContrast(undefined), undefined);
});

test('the points are outside the button, all round it', () => {
    const points = pointsAround({ x: 100, y: 50, width: 40, height: 20 });
    assert.strictEqual(points.length, 8);
    for (const p of points) {
        assert.ok(p.x < 100 || p.x > 140 || p.y < 50 || p.y > 70, JSON.stringify(p));
    }
});
