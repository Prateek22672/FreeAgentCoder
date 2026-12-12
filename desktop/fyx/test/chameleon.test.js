'use strict';

// The Chameleon look (menubarLook 'match'): picking the colour under the bar from a line of samples, deciding when it moved enough
// to send on, and what colour the bar's text and icons get. Pure logic; nothing here reads the screen (lib/desk.js does that).
const test = require('node:test');
const assert = require('node:assert/strict');
const mb = require('../lib/menubar');
const wall = require('../lib/wall');

test('the dominant colour is the fullest bucket of samples, averaged inside it', () => {
    // 20 dark editor pixels with a little noise, 4 of a bright icon
    const editor = Array.from({ length: 20 }, (_, i) => [30 + (i % 3), 30 + (i % 2), 31]);
    const icons = Array.from({ length: 4 }, () => [240, 20, 20]);
    const [r, g, b] = mb.dominantColor([...icons, ...editor]);
    assert.ok(Math.abs(r - 31) <= 1 && Math.abs(g - 30) <= 1 && b === 31, `got ${r},${g},${b}`);
});

test('an orange wall with a few icon pixels on it stays orange, not mud', () => {
    const wallPx = Array.from({ length: 18 }, (_, i) => [232 + (i % 3), 100 + (i % 2), 30]);
    const noise = [[255, 255, 255], [0, 0, 0], [20, 120, 220], [90, 90, 90], [10, 200, 10]];
    const rgb = mb.dominantColor([...noise.slice(0, 2), ...wallPx, ...noise.slice(2)]);
    assert.ok(Math.abs(rgb[0] - 233) <= 2 && Math.abs(rgb[1] - 100) <= 2 && rgb[2] === 30, `got ${rgb}`);
    assert.equal(mb.toHex(mb.dominantColor(Array.from({ length: 24 }, () => [0xE8, 0x64, 0x1E]))), '#E8641E');
});

test('the first bucket found wins a tie, and nothing to pick from gives null', () => {
    assert.deepEqual(mb.dominantColor([[10, 10, 10], [200, 200, 200]]), [10, 10, 10]);
    assert.equal(mb.dominantColor([]), null);
    assert.equal(mb.dominantColor(undefined), null);
    assert.equal(mb.dominantColor([null, 'x', [1, 2]]), null);
});

test('samples are clamped to 0..255 and junk channels count as 0', () => {
    assert.deepEqual(mb.dominantColor([[300, -5, 'a']]), [255, 0, 0]);
});

test('colorsDiffer only reports a channel that moved by more than 6, or a first colour', () => {
    assert.equal(mb.colorsDiffer([30, 30, 30], [36, 24, 30]), false);
    assert.equal(mb.colorsDiffer([30, 30, 30], [37, 30, 30]), true);
    assert.equal(mb.colorsDiffer([30, 30, 30], [30, 30, 23]), true);
    assert.equal(mb.colorsDiffer(null, [1, 2, 3]), true);
    assert.equal(mb.colorsDiffer([1, 2, 3], null), true);
    assert.equal(mb.colorsDiffer([100, 100, 100], [110, 100, 100], 12), false);
});

test('hex round trips, in capitals, and parseHex takes the short forms and refuses the rest', () => {
    assert.equal(mb.toHex([31, 31, 31]), '#1F1F1F');
    assert.equal(mb.toHex([222, 225, 230]), '#DEE1E6');
    assert.equal(mb.toHex([300, -4, 7.6]), '#FF0008');
    assert.deepEqual(mb.parseHex('#1F1F1F'), [31, 31, 31]);
    assert.deepEqual(mb.parseHex('dee1e6'), [222, 225, 230]);
    assert.deepEqual(mb.parseHex('#fff'), [255, 255, 255]);
    for (const bad of ['', '#12', '#12345', '#GGGGGG', 'red', null, undefined, '#1234567', 'url(x)']) {
        assert.equal(mb.parseHex(bad), null, String(bad));
    }
});

test('text on the bar is white on dark colours and black on light ones, by the glass rule (0.179)', () => {
    assert.equal(wall.LIGHT_ABOVE, 0.179);
    assert.equal(mb.isDarkRgb([0x1F, 0x1F, 0x1F]), true, 'VS Code grey');
    assert.equal(mb.isDarkRgb([0xDE, 0xE1, 0xE6]), false, 'Chrome light grey');
    assert.equal(mb.isDarkRgb([0xE8, 0x64, 0x1E]), false, 'bright orange gets black text');
    assert.equal(mb.isDarkRgb([0x0B, 0x3D, 0x91]), true, 'deep blue');
    assert.equal(mb.isDarkRgb([0, 0, 0]), true);
    assert.equal(mb.isDarkRgb([255, 255, 255]), false);
});

test('luminanceRgb matches the strip luminance of a solid picture and clamps its input', () => {
    assert.equal(wall.luminanceRgb(0, 0, 0), 0);
    assert.ok(Math.abs(wall.luminanceRgb(255, 255, 255) - 1) < 1e-9);
    // a 2x1 BGRA picture of one colour has the same luminance as that colour
    const bgra = Buffer.from([30, 100, 232, 255, 30, 100, 232, 255]);
    assert.ok(Math.abs(wall.luminanceOf(bgra, 2) - wall.luminanceRgb(232, 100, 30)) < 1e-9);
    assert.equal(wall.luminanceRgb(999, -3, 'x'), wall.luminanceRgb(255, 0, 0));
});

test('the sample line is 2 px under the bar, 24 points across the width, none in the island', () => {
    const pts = mb.samplePoints({ left: 0, width: 1920, top: 0, heightPx: 34 });
    assert.equal(pts.length, 24);
    assert.ok(pts.every((p) => p.y === 36 && p.x >= 4 && p.x <= 1916));
    const xs = pts.map((p) => p.x);
    assert.deepEqual(xs, [...xs].sort((a, b) => a - b));
    assert.equal(new Set(xs).size, 24, 'no two samples on the same pixel');

    const skip = { from: 800, to: 1120 };
    const spared = mb.samplePoints({ left: 0, width: 1920, top: 0, heightPx: 34, skip });
    assert.equal(spared.length, 24);
    assert.ok(spared.every((p) => p.x <= skip.from || p.x >= skip.to), 'none inside the island');
    assert.ok(spared.some((p) => p.x < skip.from) && spared.some((p) => p.x > skip.to), 'both sides are read');
});

test('on a second display the points follow its left edge and scale, and a bar with no width has none', () => {
    const pts = mb.samplePoints({ left: 1920, width: 1500, top: 0, heightPx: 51 });
    assert.ok(pts.every((p) => p.x >= 1924 && p.x <= 3416 && p.y === 53));
    assert.deepEqual(mb.samplePoints({ left: 0, width: 6, top: 0, heightPx: 34 }), []);
    assert.deepEqual(mb.samplePoints({ left: 0, width: 1920, top: 0, heightPx: 34, count: 0 }), []);
    const top = mb.samplePoints({ left: 0, width: 400, top: 10, heightPx: 25, count: 4 });
    assert.equal(top.length, 4);
    assert.ok(top.every((p) => p.y === 37));
});

test('an island that covers the whole bar leaves nothing to read rather than reading it', () => {
    assert.deepEqual(mb.samplePoints({ left: 0, width: 400, top: 0, heightPx: 30, skip: { from: 0, to: 400 } }), []);
});

test('Chameleon is a look that can be saved; Glass stays the default; a page cannot save anything else', () => {
    assert.equal(mb.DEFAULTS.menubarLook, 'auto');
    assert.deepEqual(mb.LOOKS, ['auto', 'match', 'light', 'dark']);
    assert.equal(mb.readSettings({ menubarLook: 'match' }).menubarLook, 'match');
    assert.equal(mb.readSettings({ menubarLook: 'chameleon' }).menubarLook, 'auto');
    assert.deepEqual(mb.cleanPatch({ menubarLook: 'match' }), { menubarLook: 'match' });
    assert.deepEqual(mb.cleanPatch({ menubarLook: 'rainbow' }), {});
});
