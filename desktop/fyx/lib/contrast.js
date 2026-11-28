'use strict';

/**
 * The floating button and the island stand out from whatever is behind them (the owner, 28 Nov): on a black title bar
 * the island's dark line could not be seen, so people pressed blindly. From a few screen colours just around it this
 * picks how it shows: light on a dark background, dark on a light one, and on a strongly coloured one a strong colour
 * of its own from the other side of the wheel, each at least 3:1 against the background (WCAG's figure for shapes).
 */

const MIN_CONTRAST = 3;

/** WCAG relative luminance of an sRGB colour, 0 (black) to 1 (white). */
function luminance([r, g, b]) {
    const lin = (c) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}

function hsl([r, g, b]) {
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

function rgbOf(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
        const k = (n + h / 30) % 12;
        return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
    };
    return [f(0), f(8), f(4)];
}

const hex = ([r, g, b]) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;

const LIGHT = [244, 242, 238];
const DARK = [12, 12, 14];

/** The middle colour of the samples, channel by channel (a stray icon pixel does not swing it, as an average would). */
function middle(samples) {
    const mid = (values) => {
        const sorted = [...values].sort((a, b) => a - b);
        return sorted[Math.floor(sorted.length / 2)];
    };
    return [0, 1, 2].map((i) => mid(samples.map((s) => s[i])));
}

/**
 * How to show over these screen colours ([r, g, b] each): `mode` is dark (the background is dark, so Fyx is light),
 * light (the opposite) or color (a strong colour behind, so a strong colour of its own); `line` is the colour for the
 * island's resting line and the button's ring, `edge` a hairline round the capsule, `bg` what it read. Undefined with no
 * samples.
 */
function pickContrast(samples) {
    const usable = (samples || []).filter((s) => Array.isArray(s) && s.length === 3 && s.every((c) => Number.isFinite(c)));
    if (!usable.length) {
        return undefined;
    }
    const bg = middle(usable);
    const { h, s, l } = hsl(bg);
    const darkBg = luminance(bg) < 0.18;
    const base = darkBg ? LIGHT : DARK;
    let line = base;
    let mode = darkBg ? 'dark' : 'light';
    // A strongly coloured background (a blue browser bar, a green terminal): a strong colour from the other side of the
    // wheel, as long as it reads at least as well as plain light or dark would need to.
    if (s >= 0.45 && l > 0.15 && l < 0.85) {
        const opposite = (h + 180) % 360;
        for (const tryL of darkBg ? [0.72, 0.8, 0.62] : [0.32, 0.24, 0.42]) {
            const candidate = rgbOf(opposite, 0.9, tryL);
            if (contrast(candidate, bg) >= MIN_CONTRAST) {
                line = candidate;
                mode = 'color';
                break;
            }
        }
    }
    if (contrast(line, bg) < MIN_CONTRAST) {
        line = contrast(LIGHT, bg) >= contrast(DARK, bg) ? LIGHT : DARK;
    }
    return { mode, line: hex(line), edge: hex(base), bg: hex(bg) };
}

/** Points around a rectangle, a few pixels outside it: what is behind the button, not the button. */
function pointsAround(rect, gap = 6) {
    const { x, y, width, height } = rect;
    const cx = x + width / 2;
    const cy = y + height / 2;
    return [
        { x: x - gap, y: cy },
        { x: x + width + gap, y: cy },
        { x: cx, y: y - gap },
        { x: cx, y: y + height + gap },
        { x: x - gap, y: y - gap },
        { x: x + width + gap, y: y - gap },
        { x: x - gap, y: y + height + gap },
        { x: x + width + gap, y: y + height + gap },
    ];
}

module.exports = { pickContrast, pointsAround, contrast, luminance };
