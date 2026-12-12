'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const notch = require('../lib/notch');
const mb = require('../lib/menubar');

test('islandRest: a missing or wrong value means the floating island; island, notch and line are taken', () => {
    assert.equal(notch.restMode(undefined), 'island');
    assert.equal(notch.restMode(null), 'island');
    assert.equal(notch.restMode('capsule'), 'island');
    assert.equal(notch.restMode(''), 'island');
    assert.equal(notch.restMode('island'), 'island');
    assert.equal(notch.restMode('notch'), 'notch');
    assert.equal(notch.restMode('line'), 'line');
    assert.deepEqual(notch.REST_MODES, ['island', 'notch', 'line']);
});

test('the island and the bar are 90% of 0.8.69 (pill 140 x 29 since 6 Dec, notch 171 x 29, bar 25 / 29 / 34), the open panel 100%', () => {
    assert.equal(notch.SCALE, 0.9);
    assert.equal(notch.ISLAND_SCALE, 0.9);
    assert.equal(notch.OPEN_SCALE, 1);
    // The owner, 6 Dec: a little longer at rest, not drastically: 155 where it was 126 (+23%), 140 DIP at the 90% scale.
    assert.equal(notch.REST_BASE_W, 155);
    assert.equal(notch.PILL_W, 140);
    assert.ok(notch.REST_BASE_W / 126 >= 1.2 && notch.REST_BASE_W / 126 <= 1.3);
    assert.equal(notch.PILL_H, 29);
    assert.equal(notch.NOTCH_W, 171);
    assert.equal(notch.NOTCH_H, 29);
    assert.equal(notch.TOP_GAP, 2);
    assert.equal(notch.BAR_PLAIN, 25);
    assert.equal(notch.BAR_PILL, 34);
    assert.equal(mb.barHeight(true, 'notch'), 29);
    assert.equal(mb.barHeight(true, 'island'), 34);
    assert.equal(mb.barHeight(true), 34);
    assert.equal(mb.barHeight(false), 25);
});

test('the pill sits at the middle of the bar (2 px down), with the bar on or off; the notch is flush', () => {
    assert.equal(notch.islandTopFor('island', 34), 2);
    assert.equal(notch.islandTopFor(undefined, 34), 2);
    assert.equal(notch.islandTopFor('line', 34), 2);
    assert.equal(notch.islandTopFor('notch', 29), 0);
    assert.equal(notch.islandTopFor('island', 0), notch.TOP_GAP);
});

test('the CSS reads the same scales as lib/notch.js: the island --k and --ko in float.css, the bar --k in menubar.css', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const float = fs.readFileSync(path.join(__dirname, '..', 'ui', 'float.css'), 'utf8');
    const bar = fs.readFileSync(path.join(__dirname, '..', 'ui', 'menubar.css'), 'utf8');
    assert.equal(Number(/--k:\s*([\d.]+)/.exec(float)[1]), notch.ISLAND_SCALE);
    assert.equal(Number(/--ko:\s*([\d.]+)/.exec(float)[1]), notch.OPEN_SCALE);
    assert.equal(Number(/--k:\s*([\d.]+)/.exec(bar)[1]), notch.SCALE);
});

test('the bar keeps the resting island plus 14 px each side free in its middle', () => {
    assert.equal(notch.NOTCH_MARGIN, 14);
    assert.equal(notch.centreGap(), 199);
    assert.equal(notch.gapFor('notch'), 199);
    // The pill grew to 140, so the gap beside it grew with it (140 + 2 x 14): the bar's items never sit under it.
    assert.equal(notch.gapFor('island'), 168);
    assert.equal(notch.gapFor(undefined), 168);
    assert.equal(notch.gapFor('line'), 148);
    assert.equal(notch.gapFor('island'), notch.PILL_W + notch.NOTCH_MARGIN * 2);
});

test('the CSS and the page read the same resting width as lib/notch.js (155 at the 90% scale), and the menu bar snapshot uses the same gap', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'float.css'), 'utf8');
    const js = fs.readFileSync(path.join(__dirname, '..', 'ui', 'float.js'), 'utf8');
    const bar = fs.readFileSync(path.join(__dirname, '..', 'ui', 'menubar.js'), 'utf8');
    assert.equal(Number(/--pw:\s*round\(calc\((\d+)px \* var\(--k\)\), 1px\)/.exec(css)[1]), notch.REST_BASE_W);
    assert.match(js, new RegExp(`REST_PILL = ${notch.REST_BASE_W}\\b`));
    assert.match(bar, new RegExp(`shape === 'line' \\? 148 : ${notch.gapFor('island')}, app:`));
});

test('when room runs short the lowest-priority items go first, whole, in order', () => {
    const items = ['fyx', 'media', 'wifi', 'battery', 'volume', 'control', 'clock'];
    const widths = { fyx: 32, media: 32, wifi: 32, battery: 64, volume: 32, control: 32, clock: 140 };
    const order = ['media', 'focus', 'fyx', 'wifi', 'volume', 'battery', 'control', 'clock'];
    // Everything fits: nothing is dropped.
    assert.deepEqual(notch.dropToFit(items, widths, 400, order), items);
    // 364 wide in all; 300 left: media goes first, then the Fyx dot.
    assert.deepEqual(notch.dropToFit(items, widths, 300, order), ['wifi', 'battery', 'volume', 'control', 'clock']);
    // Tighter: then Wi-Fi and the sound.
    assert.deepEqual(notch.dropToFit(items, widths, 240, order), ['battery', 'control', 'clock']);
    // The clock is kept longest; with no room at all everything goes rather than a word being cut.
    assert.deepEqual(notch.dropToFit(items, widths, 150, order), ['clock']);
    assert.deepEqual(notch.dropToFit(items, widths, 140, order), ['clock']);
    assert.deepEqual(notch.dropToFit(items, widths, 10, order), []);
});
