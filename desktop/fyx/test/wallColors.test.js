'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { contrast, paletteFromPixels } = require('../lib/wallColors');

/** A picture from colours, each covering a share of it, given as [r, g, b, how many pixels]. Blue first, as Windows gives it. */
const picture = (parts) => Uint8Array.from(parts.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [b, g, r, 255]).flat()));

const hueOf = (color) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
    const hi = Math.max(r, g, b);
    const d = hi - Math.min(r, g, b);
    if (!d) return 0;
    return ((hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
};

const WALLPAPERS = {
    'a red car at dusk': picture([[210, 60, 20, 500], [20, 20, 30, 400], [40, 60, 180, 100]]),
    'a bright beach': picture([[250, 235, 200, 500], [60, 170, 220, 400], [240, 240, 240, 100]]),
    'a night forest': picture([[8, 30, 20, 700], [20, 70, 40, 250], [200, 170, 60, 50]]),
    'plain grey': picture([[128, 128, 128, 1000]]),
    'pure black': picture([[0, 0, 0, 1000]]),
    'pure white': picture([[255, 255, 255, 1000]]),
    'one loud colour': picture([[255, 0, 200, 1000]]),
};

test('light or dark follows the picture', () => {
    assert.equal(paletteFromPixels(WALLPAPERS['a night forest']).dark, true);
    assert.equal(paletteFromPixels(WALLPAPERS['a bright beach']).dark, false);
    assert.equal(paletteFromPixels(WALLPAPERS['pure black']).dark, true);
    assert.equal(paletteFromPixels(WALLPAPERS['pure white']).dark, false);
});

test('the main colour comes from what stands out, not from an average', () => {
    const car = paletteFromPixels(WALLPAPERS['a red car at dusk']);
    const hue = hueOf(car.tokens['--h']);
    assert.ok(hue < 40 || hue > 340, `a red car gave a hue of ${hue}`);
    const beach = hueOf(paletteFromPixels(WALLPAPERS['a bright beach']).tokens['--h']);
    assert.ok(beach > 170 && beach < 230 || beach > 25 && beach < 60, `a beach gave a hue of ${beach}`);
});

test('blue-first pixels and red-first pixels mean the same colours', () => {
    const asWindows = picture([[210, 60, 20, 100]]);
    const asPage = Uint8Array.from(Array.from({ length: 100 }, () => [210, 60, 20, 255]).flat());
    assert.deepEqual(paletteFromPixels(asWindows, true).tokens, paletteFromPixels(asPage, false).tokens);
});

test('whatever the picture, every word stays readable on what it sits on', () => {
    for (const [name, pixels] of Object.entries(WALLPAPERS)) {
        const { tokens } = paletteFromPixels(pixels);
        for (const [on, ink] of [['--h', '--h-ink'], ['--f', '--f-ink'], ['--d', '--d-ink'], ['--wait', '--wait-ink'], ['--done', '--done-ink'], ['--fail', '--fail-ink'], ['--a', '--a-ink'], ['--panel', '--ink'], ['--glass', '--ink']]) {
            const seen = contrast(tokens[on], tokens[ink]);
            assert.ok(seen >= 4.5, `${name}: ${ink} on ${on} is only ${seen.toFixed(2)}`);
        }
    }
});

test('a picture with no colour gets a calm neutral, not a loud guess', () => {
    const { tokens } = paletteFromPixels(WALLPAPERS['plain grey']);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tokens['--h'].slice(i, i + 2), 16));
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 90, tokens['--h']);
});

test('nothing to read gives something usable, not an error', () => {
    assert.ok(paletteFromPixels(new Uint8Array(0)).tokens['--glass']);
});
