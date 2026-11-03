'use strict';

/**
 * Colours for Fyx taken from the person's wallpaper, so it looks made for their desktop. Worked out here from the picture's
 * own pixels: the colours that really stand out in it, not an average, which would come out as mud. Light or dark follows
 * the picture, and words on every colour are checked to be readable, whatever the picture is.
 */

const BINS = 36;
const MIN_APART = 40;

function hslOf(r, g, b) {
    const [x, y, z] = [r / 255, g / 255, b / 255];
    const hi = Math.max(x, y, z);
    const lo = Math.min(x, y, z);
    const l = (hi + lo) / 2;
    if (hi === lo) {
        return { h: 0, s: 0, l };
    }
    const d = hi - lo;
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = hi === x ? ((y - z) / d + 6) % 6 : hi === y ? (z - x) / d + 2 : (x - y) / d + 4;
    return { h: h * 60, s, l };
}

function hex(h, s, l) {
    const f = (n) => {
        const k = (n + h / 30) % 12;
        const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
        return Math.round((l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
}

function luminance(color) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

const apart = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** The hues that stand out: vivid ones count far more than greys, which every photograph is full of. */
function hues(pixels, bgra) {
    const bins = new Float64Array(BINS);
    let light = 0;
    let total = 0;
    let count = 0;
    for (let i = 0; i + 3 < pixels.length; i += 4) {
        const r = pixels[bgra ? i + 2 : i];
        const g = pixels[i + 1];
        const b = pixels[bgra ? i : i + 2];
        const { h, s, l } = hslOf(r, g, b);
        const weight = s * s * (1 - Math.abs(2 * l - 1));
        bins[Math.floor(h / (360 / BINS)) % BINS] += weight;
        total += weight;
        light += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        count++;
    }
    const smooth = [...bins].map((v, i) => v + 0.5 * (bins[(i + 1) % BINS] + bins[(i + BINS - 1) % BINS]));
    const order = smooth.map((v, i) => [v, (i + 0.5) * (360 / BINS)]).sort((a, b) => b[0] - a[0]);
    const peaks = [];
    for (const [, hue] of order) {
        if (peaks.every((p) => apart(p, hue) >= MIN_APART)) {
            peaks.push(hue);
        }
        if (peaks.length === 3) {
            break;
        }
    }
    return { peaks, vivid: count ? total / count : 0, brightness: count ? light / count / 255 : 0.5 };
}

/** Words that read on this colour: the ink given if it does, else the one of near-black and near-white that does. */
function readable(on, ink, other) {
    return contrast(on, ink) >= 4.5 ? ink : other;
}

/**
 * The palette for a picture. pixels: four bytes each, blue first as Windows gives them unless bgra is false. A picture
 * with no real colour in it (grey, black and white) gets a calm neutral with a touch of blue.
 */
function paletteFromPixels(pixels, bgra = true) {
    const { peaks, vivid, brightness } = hues(pixels, bgra);
    const plain = vivid < 0.012;
    const [h1 = 225, h2 = 45, h3 = 155] = plain ? [225, 225, 225] : peaks.length >= 3 ? peaks : [peaks[0], (peaks[0] + 150) % 360, (peaks[0] + 210) % 360];
    const dark = brightness < 0.42;
    const tint = plain ? 0.35 : 1;
    const ink = dark ? hex(h1, 20 * tint, 95) : hex(h1, 24 * tint, 12);
    const inkOther = dark ? hex(h1, 24 * tint, 12) : hex(h1, 20 * tint, 95);
    const tile = (h, s, l) => hex(h, s * tint, l);
    const [hero, focus, day, fail] = dark
        ? [tile(h1, 48, 27), tile(h2, 42, 25), tile(h3, 36, 24), tile(356, 40, 26)]
        : [tile(h1, 72, 85), tile(h2, 78, 82), tile(h3, 50, 85), tile(6, 80, 88)];
    const glass = dark ? hex(h1, 22 * tint, 10) : hex(h1, 34 * tint, 96);
    const panel = dark ? hex(h1, 18 * tint, 15) : hex(h1, 40 * tint, 99);
    const solid = dark ? hex(h1, 30 * tint, 93) : hex(h1, 30 * tint, 14);
    const line = dark ? '255, 255, 255' : '40, 28, 18';
    const inkRgb = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)).join(', ');
    const tokens = {
        '--glass': glass,
        '--panel': panel,
        '--edge': `rgba(${line}, ${dark ? 0.09 : 0.09})`,
        '--ink': ink,
        '--soft': `rgba(${inkRgb}, .66)`,
        '--faint': `rgba(${inkRgb}, .46)`,
        '--row': `rgba(${line}, ${dark ? 0.06 : 0.055})`,
        '--row-hover': `rgba(${line}, ${dark ? 0.11 : 0.1})`,
        '--a': solid,
        '--a-ink': readable(solid, dark ? hex(h1, 30 * tint, 10) : '#ffffff', dark ? '#ffffff' : '#111214'),
        '--h': hero,
        '--h-ink': readable(hero, ink, inkOther),
        '--f': focus,
        '--f-ink': readable(focus, ink, inkOther),
        '--d': day,
        '--d-ink': readable(day, ink, inkOther),
        '--wait': focus,
        '--wait-ink': readable(focus, ink, inkOther),
        '--done': day,
        '--done-ink': readable(day, ink, inkOther),
        '--fail': fail,
        '--fail-ink': readable(fail, ink, inkOther),
        '--g1': tile(h1, 70, dark ? 60 : 72),
        '--g2': tile(h2, 60, dark ? 45 : 62),
        '--g3': tile(h3, 55, dark ? 60 : 82),
        '--lift': dark ? '0 16px 38px rgba(0, 0, 0, .5)' : '0 14px 34px rgba(40, 28, 18, .16)',
    };
    return { dark, tokens, swatch: [hero, focus, day] };
}

module.exports = { paletteFromPixels, contrast };
